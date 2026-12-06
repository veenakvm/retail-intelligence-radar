// Looks up each pipeline account on the web and fills its profile: website, retail division, annual
// revenue, employee size, headquarters, locations, GCC / non-GCC, whether it is hiring for QA, plus a
// fit score with reason and next step (used as the account's score when it did not come from a news signal,
// e.g. existing clients uploaded from a spreadsheet). Every value comes from a page found by the search.
import Anthropic from '@anthropic-ai/sdk';
import { budgetAllows, recordUsage } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { RETAIL_DIVISIONS } from '../src/lib/divisions.ts';
import { SERVICE_LINE_NAMES } from '../src/lib/serviceLines.ts';
import { priorityForScore } from '../src/lib/icp.ts';
import { loadParameters, parameterGuide, weightedScore, type Parameter } from './scoring.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
// SEARCH_MODEL (GitHub variable) sets the model for the web-search steps; Haiku is far cheaper per token.
const MODEL = process.env.SEARCH_MODEL || process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
const LIMIT = Number(process.env.ACCOUNT_LIMIT || 20);

interface Profile {
  website: string; retail_division: string; annual_revenue: string; employee_size: string; headquarters: string;
  locations: string; gcc_status: string; hiring_qa: string; fit_score: number; score_reason: string;
  score_improvement: string; service_line: string; sources: string[]; ratings?: Record<string, number | null>;
}

let PARAMS: Parameter[] = [];
const PROMPT = (company: string, hint: string) => `Research the company "${company}" (${hint}) on the web and fill in its profile for AlgoShack's sales team.
AlgoShack sells algoQA, an AI-augmented autonomous quality engineering platform (test automation, self-healing tests, regression intelligence) plus quality engineers, to retail and digital-commerce companies in India and the USA that build their own software (web, apps, POS, store systems, e-commerce).

Fields:
- website: the company's main website, or "".
- retail_division: one of ${RETAIL_DIVISIONS.map(d => `"${d}"`).join(', ')}, or "" if none fits.
- annual_revenue: latest annual revenue as published, with currency and year (e.g. "₹2,340 crore (FY25)", "$1.2B (2024)"), or "" if not found.
- employee_size: employee count or range as published (e.g. "about 5,000", "1,001–5,000"), or "".
- headquarters: city and country of the head office, or "".
- locations: every location where the company exists, as a list separated by "; ": each country it operates in, and within each the states or cities where it has stores, offices, warehouses or technology/R&D centres, with counts where published (e.g. "India: Kerala, Karnataka (Bengaluru tech centre), Tamil Nadu, Maharashtra; UAE: Dubai, Abu Dhabi; USA: New Jersey; 350+ stores in 13 countries"). "" if not found.
- gcc_status: "GCC" if the company runs a global capability centre / technology centre in India for a parent outside India (or is such a centre), "Non-GCC" otherwise, "" if unclear.
- hiring_qa: "Yes" if you find current job openings for QA, test automation, SDET or quality engineering roles at the company, "No" if you checked its careers page or job listings and found none, "" if you could not check.
- ratings: rate each scoring parameter below 0-10 from what you found (10 = strongly present), null if you found nothing about it:
${parameterGuide(PARAMS)}
- fit_score: 0-100 overall (it is recalculated from your ratings with the team's weights). Low for companies that only resell, have no in-house software, or are not retail/commerce.
- score_reason: one short sentence on the 2-3 facts that drove the score.
- score_improvement: one short sentence on what the sales team should find out or do next to strengthen the lead.
- service_line: the best match from ${SERVICE_LINE_NAMES.map(s => `"${s}"`).join(', ')}.
- sources: the URLs of the pages you used.
Rules: only facts from pages you found; never guess numbers; "" when not found.
End your reply with one line of JSON and nothing after it: {"website": "", "retail_division": "", "annual_revenue": "", "employee_size": "", "headquarters": "", "locations": "", "gcc_status": "", "hiring_qa": "", "ratings": {${PARAMS.map(p => `"${p.name}": 0`).join(", ")}}, "fit_score": 0, "score_reason": "", "score_improvement": "", "service_line": "", "sources": []}`;

const LOCATIONS_ONLY = !!process.env.LOCATIONS_ONLY;
const LOCATIONS_PROMPT = (company: string, hint: string) => `List every location where the company "${company}" (${hint}) exists: each country it operates in, and within each country the states or cities where it has stores, offices, warehouses, factories or technology/R&D centres, with counts where published (e.g. number of stores per country). Also give its headquarters (city, country). Use the company website (store locator, about, investor pages), annual reports and news. Only facts from pages you found.
End your reply with one line of JSON and nothing after it: {"headquarters": "City, Country", "locations": "Country: city, city (n stores); Country: ...; total ...", "sources": []}`;

async function research(company: string, hint: string): Promise<Profile | null> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: LOCATIONS_ONLY ? LOCATIONS_PROMPT(company, hint) : PROMPT(company, hint) }];
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 5000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }],
      messages,
    });
    await recordUsage(res, 'Account lookup (web search)', company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    const at = LOCATIONS_ONLY ? text.search(/\{\s*"headquarters"/) : text.search(/\{\s*"website"/);
    if (at < 0) return null;
    try { return JSON.parse(text.slice(at).replace(/```\s*$/, '').trim()) as Profile; } catch { return null; }
  }
  return null;
}

PARAMS = await loadParameters(db);
const only = (process.env.ONLY ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const { data: opps, error } = await db.from('opportunities')
  .select('id, company, company_website, company_domain, trigger, fit, priority, signal_id, account_type, enriched_at, signal:signals(fit_score)')
  .neq('stage', 'Closed').order('created_at', { ascending: false });
if (error) throw new Error(error.message);
type Opp = { id: string; company: string; company_website: string; company_domain: string; trigger: string; fit: string; priority: string; signal_id: string | null; account_type: string; enriched_at: string | null; signal: { fit_score: number | null } | null };
const todo = (opps as unknown as Opp[]).filter(o => only.length ? only.includes(o.company.toLowerCase()) : LOCATIONS_ONLY ? true : !o.enriched_at).slice(0, LIMIT);
console.log(`Open accounts: ${opps.length} · to look up now: ${todo.length}`);

let done = 0, failed = 0;
let hasRatingsColumn = true;
async function work(o: Opp) {
  try {
    const hint = [o.company_website || o.company_domain, o.account_type === 'Existing client' ? 'an existing AlgoShack client' : '', o.trigger].filter(Boolean).join('; ').slice(0, 300) || 'retail or digital commerce company';
    const p = await research(o.company, hint);
    if (!p) { failed++; console.log(`– ${o.company}: no answer`); return; }
    if (LOCATIONS_ONLY) {
      // "Unknown", "not found" and similar are left blank instead of being written into the column.
      const clean = (v: unknown) => { const t = typeof v === 'string' ? v.trim() : ''; return /^(unknown|not found|not researched|no public|n\/a|none)\b/i.test(t) || /not (found|published) in (the )?sources/i.test(t) ? '' : t; };
      const loc = clean(p.locations);
      const hq = clean(p.headquarters);
      if (!loc && !hq) { console.log(`– ${o.company}: no locations found`); return; }
      const patch: Record<string, unknown> = {};
      if (loc) patch.locations = loc;
      if (hq) patch.headquarters = hq;
      const { error: le } = await db.from('opportunities').update(patch).eq('id', o.id);
      if (le) throw new Error(le.message);
      done++; console.log(`✓ ${o.company}: ${hq} · ${loc.slice(0, 160)}`);
      return;
    }
    const pick = (v: unknown, allowed?: readonly string[]) => { const t = typeof v === 'string' ? v.trim() : ''; return allowed && !allowed.includes(t) ? '' : t; };
    const ratings = Object.fromEntries(Object.entries(p.ratings ?? {}).filter(([k, v]) => PARAMS.some(x => x.name === k) && typeof v === 'number').map(([k, v]) => [k, Math.max(0, Math.min(10, Math.round(v as number)))]));
    const score = weightedScore(ratings, PARAMS) ?? (Number.isFinite(p.fit_score) ? Math.max(0, Math.min(100, Math.round(p.fit_score))) : null);
    const patch: Record<string, unknown> = {
      company_website: pick(p.website) || o.company_website,
      retail_division: pick(p.retail_division, RETAIL_DIVISIONS),
      annual_revenue: pick(p.annual_revenue), employee_size: pick(p.employee_size),
      headquarters: pick(p.headquarters), locations: pick(p.locations),
      gcc_status: pick(p.gcc_status, ['GCC', 'Non-GCC']), hiring_qa: pick(p.hiring_qa, ['Yes', 'No']),
      fit_score: score, ...(Object.keys(ratings).length && hasRatingsColumn ? { param_ratings: ratings } : {}), score_reason: pick(p.score_reason), score_improvement: pick(p.score_improvement),
      profile_sources: (Array.isArray(p.sources) ? p.sources : []).filter(u => /^https?:\/\//.test(u)).slice(0, 8).join('\n'),
      enriched_at: new Date().toISOString(),
    };
    if (!o.fit && pick(p.service_line, SERVICE_LINE_NAMES)) patch.fit = pick(p.service_line, SERVICE_LINE_NAMES);
    // Accounts without a news signal (e.g. uploaded clients) take their priority from this score.
    if (o.signal?.fit_score == null && score != null) patch.priority = priorityForScore(score);
    let { error: e } = await db.from('opportunities').update(patch).eq('id', o.id);
    if (e && /param_ratings/.test(e.message)) { hasRatingsColumn = false; delete patch.param_ratings; ({ error: e } = await db.from('opportunities').update(patch).eq('id', o.id)); }
    if (e) throw new Error(e.message);
    done++;
    console.log(`✓ ${o.company}: ${[patch.retail_division, patch.annual_revenue, patch.employee_size, patch.headquarters, patch.gcc_status, patch.hiring_qa && `QA hiring ${patch.hiring_qa}`, `score ${score}`].filter(Boolean).join(' · ')}`);
  } catch (e) {
    failed++;
    const msg = (e as Error).message;
    console.log(`✗ ${o.company}: ${msg.slice(0, 200)}`);
    if (/credit balance is too low/i.test(msg)) { outOfCredit = true; console.log('Stopping: the Anthropic account is out of credit.'); }
  }
}
let outOfCredit = false;
for (let i = 0; i < todo.length && !outOfCredit; i += 3) {
  if (!(await budgetAllows('search'))) break;
  await Promise.all(todo.slice(i, i + 3).map(work));
}
console.log(`Accounts updated: ${done} of ${todo.length} · failed: ${failed}`);
