// Finds the public LinkedIn profile link for people at pipeline accounts, using a web search limited to
// linkedin.com (LinkedIn itself is never read). Saved contacts get the link on their contact record;
// people named in the news get it stored next to their name. Every link is a suggestion to check.
import Anthropic from '@anthropic-ai/sdk';
import { budgetAllows, recordUsage } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { whoTheyAre } from '../src/lib/icp.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
// SEARCH_MODEL (GitHub variable) sets the model for the web-search steps; Haiku is far cheaper per token.
// Haiku: tested 7 Dec 2026 on 20 people: 12 of 15 known links found again, none wrong, at about a quarter of the cost.
const MODEL = process.env.LINKEDIN_MODEL || 'claude-haiku-5-5';
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
const LIMIT = Number(process.env.LINKEDIN_LIMIT || 60);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

interface Target { kind: 'contact' | 'news'; name: string; title: string; company: string; save: (url: string, location: string) => Promise<void>; skip: () => Promise<void> }

/** One person: search, then a single JSON line back. Returns a profile link or ''. */
async function lookUp(t: Target): Promise<{ url: string; confidence: string; location: string }> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `Find the LinkedIn profile of ${t.name}${t.title ? `, ${t.title}` : ''}, at ${t.company}. Search linkedin.com for their name with the company.\n` +
    `Only accept a profile whose name matches and whose headline or experience shows ${t.company} (current or recent). ` +
    `If several people match and you cannot tell which, or none match, answer none.\n` +
    `End your reply with one line of JSON and nothing after it: {"url": "https://www.linkedin.com/in/...", "location": "city, country shown on the profile, or empty", "confidence": "high" | "medium" | "none"}` }];
  for (let turn = 0; turn < 3; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 2000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2, allowed_domains: ['linkedin.com'] }],
      messages,
    });
    await recordUsage(res, 'LinkedIn profile search', t.name + ' · ' + t.company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    const m = text.match(/\{[^{}]*"url"[^{}]*\}\s*$/);
    if (!m) return { url: '', confidence: 'none', location: '' };
    try {
      const j = JSON.parse(m[0]) as { url?: string; confidence?: string; location?: string };
      const ok = /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i.test(j.url ?? '') && ['high', 'medium'].includes(j.confidence ?? '');
      return ok ? { url: j.url!.replace(/\/$/, '').replace(/^https:\/\/[a-z]{2,3}\.linkedin/i, 'https://www.linkedin'), confidence: j.confidence!, location: (j.location ?? '').trim().slice(0, 120) } : { url: '', confidence: 'none', location: '' };
    } catch { return { url: '', confidence: 'none', location: '' }; }
  }
  return { url: '', confidence: 'none', location: '' };
}

// Pipeline accounts (open opportunities).
// Cost control: only accounts that are not Low priority (score 30+), unless ALL_ACCOUNTS is set.
const { data: allOpps, error: oe } = await db.from('opportunities').select('id, company, stage, priority').neq('stage', 'Closed');
if (oe) throw new Error(oe.message);
const opps = process.env.ALL_ACCOUNTS ? allOpps : allOpps.filter(o => o.priority !== 'Low');
const companies = new Map(opps.map(o => [o.company.toLowerCase(), o.company]));
const PER_ACCOUNT = Number(process.env.LINKEDIN_PER_ACCOUNT || 3);
const perCompany = new Map<string, number>();
const targets: Target[] = [];

// 1. Saved contacts without a LinkedIn link (skip ones already looked up).
const { data: contacts } = await db.from('contacts').select('id, full_name, role, company, linkedin_url, notes, do_not_contact, location').eq('linkedin_url', '').limit(5000);
// Only the people worth reaching (decision makers, buyers, champions, leadership), best first, at most PER_ACCOUNT per account.
const ranked = (contacts ?? []).map(c => ({ c, rank: whoTheyAre(c.role).rank })).filter(x => x.rank <= 8).sort((a, b) => a.rank - b.rank).map(x => x.c);
for (const c of ranked) {
  if (c.do_not_contact || !companies.has(c.company.toLowerCase()) || /LinkedIn search: none found/.test(c.notes)) continue;
  const used = perCompany.get(c.company.toLowerCase()) ?? 0;
  if (used >= PER_ACCOUNT) continue;
  perCompany.set(c.company.toLowerCase(), used + 1);
  targets.push({ kind: 'contact', name: c.full_name, title: c.role, company: c.company,
    save: async (url, location) => { await db.from('contacts').update({ linkedin_url: url, ...(location && !c.location ? { location } : {}), notes: `${c.notes ? c.notes + '\n' : ''}LinkedIn link found by web search: check it is the right person.` }).eq('id', c.id); },
    skip: async () => { await db.from('contacts').update({ notes: `${c.notes ? c.notes + '\n' : ''}LinkedIn search: none found.` }).eq('id', c.id); } });
}

// 2. People named in the news at those accounts (stored on the article). Skipped with CONTACTS_ONLY.
if (!process.env.CONTACTS_ONLY) {
const { data: signals } = await db.from('signals').select('id, company, people').not('people', 'is', null).not('company', 'is', null).limit(5000);
const seen = new Set(targets.map(t => norm(t.name) + '|' + t.company.toLowerCase()));
for (const s of signals ?? []) {
  const company = companies.get((s.company ?? '').toLowerCase());
  if (!company) continue;
  const people = (s.people ?? []) as { name: string; title: string; linkedin?: string; linkedin_checked?: boolean }[];
  people.forEach((p, i) => {
    const k = norm(p.name) + '|' + company.toLowerCase();
    if (p.linkedin_checked || seen.has(k)) return;
    seen.add(k);
    const write = async (patch: { linkedin?: string; linkedin_checked: boolean }) => {
      const { data: fresh } = await db.from('signals').select('people').eq('id', s.id).single();
      const list = ((fresh?.people ?? []) as typeof people).map((q, j) => (j === i ? { ...q, ...patch } : q));
      await db.from('signals').update({ people: list }).eq('id', s.id);
    };
    targets.push({ kind: 'news', name: p.name, title: p.title, company, save: url => write({ linkedin: url, linkedin_checked: true }), skip: () => write({ linkedin_checked: true }) });
  });
}

}
console.log(`Contacts without a LinkedIn link: ${(contacts ?? []).length}; worth looking up (buyers, champions, leadership): ${ranked.length}; at the ${opps.length} ${process.env.ALL_ACCOUNTS ? '' : 'non-Low-priority '}pipeline accounts, up to ${PER_ACCOUNT} each, not already tried:`);
console.log(`People without a LinkedIn link at ${opps.length} pipeline accounts: ${targets.length} (looking up ${Math.min(LIMIT, targets.length)})`);
let found = 0, none = 0, failed = 0;
let stop = false;
async function work(t: Target) {
  if (stop) return;
  if (!(await budgetAllows('search'))) { stop = true; console.log('Stopped: this month\'s AI budget for web searches is used up (see Usage & cost).'); return; }
  try {
    const r = await lookUp(t);
    if (r.url) { await t.save(r.url, r.location); found++; console.log(`✓ ${t.name} (${t.company}): ${r.url} [${r.confidence}]${r.location ? ' · ' + r.location : ''}`); }
    else { await t.skip(); none++; console.log(`– ${t.name} (${t.company}): no confident match`); }
  } catch (e) {
    failed++;
    const msg = (e as Error).message;
    console.log(`✗ ${t.name}: ${msg.slice(0, 200)}`);
    if (/credit balance|web search.*(disabled|not enabled)|not allowed/i.test(msg)) stop = true;
  }
}
const batch = targets.slice(0, LIMIT);
// Saved contacts four at a time; people from the news one at a time (several can share one article row).
const contactTargets = batch.filter(t => t.kind === 'contact');
for (let i = 0; i < contactTargets.length; i += 4) await Promise.all(contactTargets.slice(i, i + 4).map(work));
for (const t of batch.filter(x => x.kind === 'news')) await work(t);
console.log(`LinkedIn links found: ${found} · no confident match: ${none} · errors: ${failed} · still to look up: ${Math.max(0, targets.length - LIMIT)}`);
