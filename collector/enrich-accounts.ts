// Looks up each pipeline account on the web and fills its profile: website, retail division, annual
// revenue, employee size, headquarters, locations, GCC / non-GCC, whether it is hiring for QA, plus a
// fit score with reason and next step (used as the account's score when it did not come from a news signal,
// e.g. existing clients uploaded from a spreadsheet). Every value comes from a page found by the search.
import Anthropic from '@anthropic-ai/sdk';
import { budgetAllows, recordUsage } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { RETAIL_DIVISIONS } from '../src/lib/divisions.ts';
import { SERVICE_LINE_NAMES } from '../src/lib/serviceLines.ts';
import { priorityForScore, whoTheyAre } from '../src/lib/icp.ts';
import { mergePlaybook, scoreAccount, type Breakdown, type Criterion, type Playbook } from '../src/lib/icpPlaybook.ts';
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
  vertical?: string; subcategory?: string; qa_reason?: string; tech_landscape?: string; qe_launches?: string;
  release_cadence?: string; funding?: string; icp?: Record<string, { met?: boolean; evidence?: string }>;
  segment?: string; qa_hiring?: string; app_quality?: string; test_setup?: string;
}

// The team's playbook (Scoring tab): verticals and the research criteria of both scorecards.
let PB: Playbook = mergePlaybook(null);
{ const { data, error } = await db.from('playbook_settings').select('data').eq('id', 1).maybeSingle();
  if (error) console.log('Playbook not saved yet (run supabase/migrations/025_playbook_and_intel.sql): using the ICP deck defaults');
  PB = mergePlaybook(data?.data); }
const VERTICAL_NAMES = PB.verticals.map(v => v.name);
const subsOf = (name: string) => (PB.verticals.find(v => v.name === name)?.subcategories ?? '').split(';').map(x => x.trim()).filter(Boolean);
const RESEARCH: Criterion[] = [...PB.company, ...PB.gcc].filter((c, i, a) => c.check === 'research' && c.active && a.findIndex(x => x.key === c.key) === i);

let PARAMS: Parameter[] = [];
const PROMPT = (company: string, hint: string) => `Research the company "${company}" (${hint}) on the web and fill in its profile for AlgoShack's sales team.
AlgoShack sells algoQA, an AI-augmented autonomous quality engineering platform (test generation and automation, self-healing tests, regression intelligence) plus quality engineers (SaSo), to companies in the USA and India – including the India GCCs of global companies – that build their own software (web, mobile, API, desktop or embedded) in these verticals: ${VERTICAL_NAMES.filter(v => v !== 'Not a fit').join(', ')}.

Fields:
- website: the company's main website, or "".
- retail_division: one of ${RETAIL_DIVISIONS.map(d => `"${d}"`).join(', ')}, or "" if none fits.
- annual_revenue: latest annual revenue as published, with currency and year (e.g. "₹2,340 crore (FY25)", "$1.2B (2024)"), or "" if not found.
- employee_size: employee count or range as published (e.g. "about 5,000", "1,001–5,000"), or "".
- headquarters: city and country of the head office, or "".
- locations: every location where the company exists, as a list separated by "; ": each country it operates in, and within each the states or cities where it has stores, offices, warehouses or technology/R&D centres, with counts where published (e.g. "India: Kerala, Karnataka (Bengaluru tech centre), Tamil Nadu, Maharashtra; UAE: Dubai, Abu Dhabi; USA: New Jersey; 350+ stores in 13 countries"). "" if not found.
- gcc_status: "GCC" if the company runs a global capability centre / technology centre in India for a parent outside India (or is such a centre), "Non-GCC" otherwise, "" if unclear.
- hiring_qa: "Yes" if you find current job openings for QA, test automation, SDET or quality engineering roles at the company, "No" if you checked its careers page or job listings and found none, "" if you could not check.
- qa_hiring: the open QA roles you found: count, titles, where and when (e.g. "6 open roles: 4 SDET, 2 QA Automation Lead – Naukri and careers page, Dec 2026"), the test tools the posts ask for, or "" if none found.
- app_quality: their app's public quality: Play Store / App Store rating and what recent reviews (last 6 months) complain about (crashes, bugs, payment or checkout failures), plus any outages or failed launches in the news, with dates. "" if not found.
- test_setup: who tests today and with what: in-house QA team, contractors or a named IT services vendor; manual or scripted (Selenium, Playwright, Cypress, Appium); CI/CD. "" if not found.
- segment: "India GCC" if this is (or the account is about) the India engineering / technology centre of a global company; "India" for an Indian-headquartered company; "USA" for a US company; "" if neither.
- ratings: rate each scoring parameter below 0-10 from what you found (10 = strongly present), null if you found nothing about it:
${parameterGuide(PARAMS)}
- fit_score: 0-100 overall (it is recalculated from your ratings with the team's weights). Low for companies that only resell, have no in-house software, or are not retail/commerce.
- score_reason: one short sentence on the 2-3 facts that drove the score.
- score_improvement: one short sentence on what the sales team should find out or do next to strengthen the lead.
- service_line: the best match from ${SERVICE_LINE_NAMES.map(s => `"${s}"`).join(', ')}.
- vertical: one of ${VERTICAL_NAMES.map(v => `"${v}"`).join(', ')}:
${PB.verticals.map(v => `  ${v.name}: ${v.what}${v.include ? ` Include: ${v.include}.` : ''}${v.exclude ? ` Exclude: ${v.exclude}.` : ''}`).join('\n')}
  Use "Not a fit" for anything in this list: ${PB.negative.map(x => x.text).join('; ')}.
- subcategory: the best match for that vertical from: ${PB.verticals.map(v => `${v.name}: ${subsOf(v.name).map(s => `"${s}"`).join(', ')}`).join('; ')}.
- qa_reason: one or two sentences on why this company may need quality engineering or test automation NOW, tied to evidence with a date (e.g. "Relaunched its app on a new platform in Aug 2026 and runs weekly sale events: every release needs regression across web, Android and iOS."). Business growth alone (new stores, funding, revenue) is not a QA reason unless it comes with new software, apps, platforms or releases. "" if you found no QA-relevant evidence.
- tech_landscape: what they run, as found: e-commerce platform, web and mobile apps (Android/iOS), POS/OMS/ERP, cloud, test tools (Selenium, Playwright, Cypress, Appium), CI/CD, tech partners or IT services vendors. "" if not found.
- qe_launches: new platforms, apps, products, storefronts, replatforming or tech rollouts launched or announced in the last 12 months, each with month and year. "" if none found.
- release_cadence: how often they release (app-store update history, changelogs), e.g. "Android app updated every 1-2 weeks", or "".
- funding: latest funding round or acquisition with date and amount, or "".
- icp: for each criterion give {"met": true|false|null, "evidence": "short fact with source and date"}. true when a source shows it, or it is plainly true for a company of this kind and size (e.g. a large e-commerce marketplace has an engineering team of 30+ and releases its apps often); false only when a source shows it is not true; null when you found nothing either way (null is left out of the score, not counted against the account):
${RESEARCH.map(c => `  ${c.key}: ${c.label}. ${c.hint}.`).join('\n')}
  Size bands by vertical (staff; revenue): ${PB.verticals.filter(v => v.size_usa || v.size_india).map(v => `${v.name} – USA ${v.size_usa}; India ${v.size_india}`).join(' | ')}. A GCC: 300+ in India with 100+ in engineering.
  Buying triggers: ${PB.triggers.map(t => t.text).join('; ')}; and by vertical: ${PB.verticals.filter(v => v.triggers).map(v => `${v.name}: ${v.triggers}`).join(' | ')}.
- sources: the URLs of the pages you used.
Rules: only facts from pages you found; never guess numbers; "" when not found; "met": null when you found no evidence either way.
End your reply with one line of JSON and nothing after it: {"website": "", "retail_division": "", "annual_revenue": "", "employee_size": "", "headquarters": "", "locations": "", "gcc_status": "", "hiring_qa": "", "ratings": {${PARAMS.map(p => `"${p.name}": 0`).join(", ")}}, "fit_score": 0, "score_reason": "", "score_improvement": "", "service_line": "", "vertical": "", "subcategory": "", "qa_reason": "", "tech_landscape": "", "qe_launches": "", "release_cadence": "", "funding": "", "segment": "", "qa_hiring": "", "app_quality": "", "test_setup": "", "icp": {${RESEARCH.map(c => `"${c.key}": {"met": false, "evidence": ""}`).join(", ")}}, "sources": []}`;

const LOCATIONS_ONLY = !!process.env.LOCATIONS_ONLY;
const LOCATIONS_PROMPT = (company: string, hint: string) => `List every location where the company "${company}" (${hint}) exists: each country it operates in, and within each country the states or cities where it has stores, offices, warehouses, factories or technology/R&D centres, with counts where published (e.g. number of stores per country). Also give its headquarters (city, country). Use the company website (store locator, about, investor pages), annual reports and news. Only facts from pages you found.
End your reply with one line of JSON and nothing after it: {"headquarters": "City, Country", "locations": "Country: city, city (n stores); Country: ...; total ...", "sources": []}`;

async function research(company: string, hint: string): Promise<Profile | null> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: LOCATIONS_ONLY ? LOCATIONS_PROMPT(company, hint) : PROMPT(company, hint) }];
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 8000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: LOCATIONS_ONLY ? 6 : 8 }],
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
const BASE_COLS = 'id, company, company_website, company_domain, trigger, fit, priority, signal_id, account_type, gcc_status, enriched_at, signal:signals(fit_score)';
const loadOpps = (cols: string) => db.from('opportunities').select(cols).neq('stage', 'Closed').order('created_at', { ascending: false });
let { data: opps, error } = await loadOpps(BASE_COLS + ', qa_checked_at');
if (error && /qa_checked_at/.test(error.message)) {   // before migration 024
  console.log('QA columns missing: run supabase/migrations/024_qa_intelligence.sql');
  ({ data: opps, error } = await loadOpps(BASE_COLS));
}
if (error || !opps) throw new Error(error?.message ?? 'no data');
type Opp = { id: string; company: string; company_website: string; company_domain: string; trigger: string; fit: string; priority: string; gcc_status?: string; signal_id: string | null; account_type: string; enriched_at: string | null; qa_checked_at?: string | null; signal: { fit_score: number | null } | null };
// QA_REFRESH: look up accounts that have no QA/ICP research yet (best accounts first), not just new ones.
const QA_REFRESH = !!process.env.QA_REFRESH;
const rank = (o: Opp) => (o.priority === 'High' ? 0 : o.priority === 'Medium' ? 1 : 2);
const todo = (opps as unknown as Opp[])
  .filter(o => only.length ? only.some(x => o.company.toLowerCase() === x || o.company.toLowerCase().includes(x)) : LOCATIONS_ONLY ? true : QA_REFRESH ? !o.qa_checked_at && (process.env.ALL_ACCOUNTS || o.priority !== 'Low') : !o.enriched_at)
  .sort((a, b) => rank(a) - rank(b)).slice(0, LIMIT);
console.log(`Open accounts: ${opps.length} · to look up now: ${todo.length}`);

let done = 0, failed = 0;
let hasRatingsColumn = true;
let hasQaColumns = true;
let hasIntelColumns = true;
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
    // QA/QE intelligence and the score out of 100 from the Scoring tab (buyer and champion from the saved contacts).
    const vertical = pick(p.vertical, VERTICAL_NAMES);
    // A criterion answered null (no evidence either way) is left out, so the score counts only what was found.
    const breakdown: Breakdown = Object.fromEntries(RESEARCH.filter(c => typeof p.icp?.[c.key]?.met === 'boolean').map(c => [c.key, { met: !!p.icp?.[c.key]?.met, evidence: String(p.icp?.[c.key]?.evidence ?? '').slice(0, 300) }]));
    if (!patch.hiring_qa && p.icp?.qa_hiring_now) patch.hiring_qa = p.icp.qa_hiring_now.met ? 'Yes' : 'No';
    const segment = pick(p.segment, ['USA', 'India', 'India GCC']);
    const { data: people } = await db.from('contacts').select('role, do_not_contact').eq('opportunity_id', o.id);
    const icp = scoreAccount({ icp_breakdown: breakdown, segment, gcc_status: String(patch.gcc_status || o.gcc_status || ''), hiring_qa: String(patch.hiring_qa ?? '') },
      (people ?? []).filter(c => !c.do_not_contact).map(c => whoTheyAre(c.role).rank), PB);
    const intel = { qa_hiring: pick(p.qa_hiring), app_quality: pick(p.app_quality), test_setup: pick(p.test_setup) };
    if (hasIntelColumns) Object.assign(patch, { segment: segment || null, intel });
    const qa: Record<string, unknown> = {
      vertical, subcategory: vertical ? pick(p.subcategory, subsOf(vertical)) : '',
      qa_reason: pick(p.qa_reason), tech_landscape: pick(p.tech_landscape), qe_launches: pick(p.qe_launches),
      release_cadence: pick(p.release_cadence), funding: pick(p.funding), icp_breakdown: breakdown, icp_score: icp.score,
      qa_checked_at: new Date().toISOString(),
    };
    if (hasQaColumns) Object.assign(patch, qa);
    // Accounts without a news signal (e.g. uploaded clients) take their priority from this score.
    if (o.signal?.fit_score == null && score != null) patch.priority = priorityForScore(score);
    let { error: e } = await db.from('opportunities').update(patch).eq('id', o.id);
    if (e && /qa_reason|icp_|vertical|subcategory|qa_checked/.test(e.message)) { hasQaColumns = false; for (const k of Object.keys(qa)) delete patch[k]; console.log('QA columns missing: run supabase/migrations/024_qa_intelligence.sql'); ({ error: e } = await db.from('opportunities').update(patch).eq('id', o.id)); }
    if (e && /segment|intel/.test(e.message) && /column|schema cache/.test(e.message)) { hasIntelColumns = false; delete patch.segment; delete patch.intel; console.log('Columns missing: run supabase/migrations/025_playbook_and_intel.sql'); ({ error: e } = await db.from('opportunities').update(patch).eq('id', o.id)); }
    if (e && /param_ratings/.test(e.message)) { hasRatingsColumn = false; delete patch.param_ratings; ({ error: e } = await db.from('opportunities').update(patch).eq('id', o.id)); }
    if (e) throw new Error(e.message);
    done++;
    console.log(`✓ ${o.company}: ${[patch.retail_division, patch.annual_revenue, patch.employee_size, patch.headquarters, patch.gcc_status, patch.hiring_qa && `QA hiring ${patch.hiring_qa}`, `score ${score}`, hasQaColumns && `${qa.vertical || '?'} / ${qa.subcategory || '?'}`, hasQaColumns && `score ${icp.score ?? '?'}/100`, intel.qa_hiring && 'QA roles found', intel.app_quality && 'app quality found', hasQaColumns && (qa.qa_reason ? 'QA reason found' : 'no QA reason')].filter(Boolean).join(' · ')}`);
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
