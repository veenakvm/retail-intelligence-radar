// For each open pipeline account, finds the people who decide on or champion algoQA (AlgoShack ICP for
// retail and digital commerce) through a web search limited to linkedin.com, and saves them as contacts
// on the opportunity with their LinkedIn link, marked "found by web search: check". LinkedIn is never read.
import Anthropic from '@anthropic-ai/sdk';
import { budgetAllows, recordUsage } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { icpMatch, whoTheyAre } from '../src/lib/icp.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
// SEARCH_MODEL (GitHub variable) sets the model for the web-search steps; Haiku is far cheaper per token.
const MODEL = process.env.SEARCH_MODEL || process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
const LIMIT = Number(process.env.ACCOUNT_LIMIT || 80);
const MARK = 'ICP people web search v2';
const OLD_MARK = 'ICP people web search';
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const today = new Date().toISOString().slice(0, 10);
/** Same person written slightly differently (e.g. "Lisamadhukar" / "Lisa Mukhedkar"). */
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const samePerson = (x: string, y: string) => {
  const a = norm(x).replace(/ /g, ''), b = norm(y).replace(/ /g, '');
  return a === b || (Math.min(a.length, b.length) >= 6 && lev(a, b) <= Math.max(2, Math.floor(Math.min(a.length, b.length) / 5)));
};

const ROLES = `1. Decision maker: CTO, CIO, Chief Digital Officer, Chief Engineering Officer, Chief Product and Technology Officer; in India also Co-founder & CTO or President – Technology.
2. Engineering buyer: SVP / VP / Head / Director of Engineering, Software Engineering or Platform Engineering.
3. QA buyer: VP / Head / Director of Quality Engineering, QA, Testing or Test Automation; Head of Testing CoE.
4. Champion: QA Manager, Test Automation Manager, Quality Engineering Manager, QA or Test Architect, SDET Lead, Engineering Productivity leader.`;

interface Person { name: string; title: string; url: string; source: string; confidence: string }

async function search(company: string, hint: string): Promise<Person[]> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `List the people at ${company} (${hint}) who would decide on, buy or champion software test automation and quality engineering.\n` +
    `Search the web: the company's own website (leadership, management, about us, team pages), annual reports, press releases, news interviews, conference speaker pages, and LinkedIn.\n` +
    `Roles to look for, most important first:\n${ROLES}\n` +
    `If the company has no technology or engineering leader you can find (common at small retailers), also give its founder, CEO, managing director or head of IT, so the sales team has someone to ask for an introduction.\n` +
    `Rules: only people who work at ${company} now, as far as the sources show (not a different company with a similar name); copy names and titles as written; ` +
    `leave out sales, marketing, finance, HR, legal and store-operations roles; never guess or invent a name. ` +
    `For each person give "linkedin" (their LinkedIn profile link if you saw one, else "") and "source" (the page where you found them). At most 5 people, most important first.\n` +
    `End your reply with one line of JSON and nothing after it: {"people": [{"name": "...", "title": "...", "linkedin": "", "source": "https://...", "confidence": "high" | "medium"}]}` }];
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 5000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }],
      messages,
    });
    await recordUsage(res, 'Key people search (web search)', company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    if (process.env.DEBUG) console.log(`  [debug ${company}] ${text.slice(-500).replace(/\n/g, ' ')}`);
    const at = text.search(/\{\s*"people"/);
    if (at < 0) return [];
    try {
      const j = JSON.parse(text.slice(at).replace(/```\s*$/, '').trim()) as { people?: { name: string; title: string; linkedin?: string; source?: string; confidence: string }[] };
      return (j.people ?? [])
        .filter(p => p.name?.trim().split(/\s+/).length >= 2 && ['high', 'medium'].includes(p.confidence) && /^https?:\/\//.test(p.source ?? ''))
        .filter(p => icpMatch(p.title).fit !== 'not' || whoTheyAre(p.title).label.startsWith('Leadership') || /\b(head|director|vp|chief)\b.*\b(it|information technology)\b/i.test(p.title))
        .map(p => {
          const li = /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i.test(p.linkedin ?? '') ? p.linkedin!.replace(/\/$/, '').replace(/^https:\/\/[a-z]{2,3}\.linkedin/i, 'https://www.linkedin') : '';
          return { name: p.name.trim(), title: (p.title ?? '').trim(), url: li, source: p.source!, confidence: p.confidence };
        });
    } catch { return []; }
  }
  return [];
}
const { data: opps, error } = await db.from('opportunities').select('id, company, company_domain, trigger, notes, stage, priority').neq('stage', 'Closed').order('updated_at', { ascending: false });
if (error) throw new Error(error.message);
// Report only: open accounts with no one linked to them (shown as "No one yet" in the pipeline).
if (process.env.REPORT_EMPTY) {
  const { data: linked } = await db.from('contacts').select('opportunity_id').not('opportunity_id', 'is', null).limit(10000);
  const has = new Set((linked ?? []).map(c => c.opportunity_id));
  const empty = opps.filter(o => !has.has(o.id));
  console.log(`Open accounts with no one linked: ${empty.length} of ${opps.length}`);
  for (const o of empty) console.log(`  · ${o.company} — ${(o.notes ?? '').split('\n').find((l: string) => l.startsWith(OLD_MARK)) ?? 'not searched yet'}`);
  process.exit(0);
}
const only = (process.env.ONLY ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
// Cost control: Low-priority accounts (score 29 or below) are skipped unless named in ONLY or ALL_ACCOUNTS is set.
const todo = opps.filter(o => only.length ? only.includes(o.company.toLowerCase()) : !(o.notes ?? '').includes(MARK) && (process.env.ALL_ACCOUNTS || o.priority !== 'Low')).slice(0, LIMIT);
console.log(`Open pipeline accounts: ${opps.length} · to search now: ${todo.length}`);

let added = 0, accountsWithPeople = 0, failed = 0;
async function work(o: (typeof todo)[number]) {
  try {
    const hint = [o.company_domain, o.trigger].filter(Boolean).join('; ').slice(0, 300) || 'retail or digital commerce company';
    const found = await search(o.company, hint);
    const { data: existing } = await db.from('contacts').select('full_name, linkedin_url').or(`opportunity_id.eq.${o.id},company.ilike."${o.company.replace(/["\\]/g, '')}"`);
    const names = new Set((existing ?? []).map(c => norm(c.full_name)));
    const links = new Set((existing ?? []).map(c => (c.linkedin_url || '').toLowerCase()).filter(Boolean));
    const known = (existing ?? []).map(c => c.full_name);
    const fresh = found.filter(p => !names.has(norm(p.name)) && !known.some(k => samePerson(k, p.name)) && !(p.url && links.has(p.url.toLowerCase())));
    if (fresh.length) {
      const { error: e } = await db.from('contacts').insert(fresh.map(p => ({
        company: o.company, opportunity_id: o.id, full_name: p.name, role: p.title, linkedin_url: p.url,
        source: `Found by web search, ${today}`,
        notes: `Found by web search (${p.confidence} confidence) on ${p.source}. Check they are still in the role. Email and phone not yet found.`,
      })));
      if (e) throw new Error(e.message);
      added += fresh.length; accountsWithPeople++;
    }
    const kept = (o.notes ?? '').split('\n').filter((l: string) => !l.startsWith(OLD_MARK)).join('\n');
    await db.from('opportunities').update({ notes: `${kept ? kept + '\n' : ''}${MARK} ${today}: ${fresh.length} added.` }).eq('id', o.id);
    console.log(`${fresh.length ? '✓' : '–'} ${o.company}: ${fresh.map(p => `${p.name} (${p.title})`).join('; ') || 'no confident matches'}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${o.company}: ${(e as Error).message.slice(0, 200)}`);
  }
}
for (let i = 0; i < todo.length; i += 3) {
  if (!(await budgetAllows('search'))) break;
  await Promise.all(todo.slice(i, i + 3).map(work));
}
console.log(`People added: ${added} at ${accountsWithPeople} of ${todo.length} accounts · errors: ${failed}`);
