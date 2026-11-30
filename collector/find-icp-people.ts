// For each open pipeline account, finds the people who decide on or champion algoQA (AlgoShack ICP for
// retail and digital commerce) through a web search limited to linkedin.com, and saves them as contacts
// on the opportunity with their LinkedIn link, marked "found by web search: check". LinkedIn is never read.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { icpMatch } from '../src/lib/icp.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const LIMIT = Number(process.env.ACCOUNT_LIMIT || 80);
const MARK = 'ICP people web search';
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const today = new Date().toISOString().slice(0, 10);

const ROLES = `1. Decision maker: CTO, CIO, Chief Digital Officer, Chief Engineering Officer, Chief Product and Technology Officer; in India also Co-founder & CTO or President – Technology.
2. Engineering buyer: SVP / VP / Head / Director of Engineering, Software Engineering or Platform Engineering.
3. QA buyer: VP / Head / Director of Quality Engineering, QA, Testing or Test Automation; Head of Testing CoE.
4. Champion: QA Manager, Test Automation Manager, Quality Engineering Manager, QA or Test Architect, SDET Lead, Engineering Productivity leader.`;

interface Person { name: string; title: string; url: string; confidence: string }

async function search(company: string, hint: string): Promise<Person[]> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `Find the people at ${company} (${hint}) who would decide on, buy or champion test automation and quality engineering, by searching linkedin.com.\n` +
    `Look for these roles, most important first:\n${ROLES}\n` +
    `Rules: only people whose LinkedIn profile shows they CURRENTLY work at ${company} (not a different company with a similar name); copy the name and title as shown; ` +
    `leave out IT infrastructure, security, data, sales, marketing, finance, HR and operations roles, and CEOs or founders unless they are the CTO. ` +
    `Never guess a name or a link. At most 6 people. If you find none, return an empty list.\n` +
    `End your reply with one line of JSON and nothing after it: {"people": [{"name": "...", "title": "...", "url": "https://www.linkedin.com/in/...", "confidence": "high" | "medium"}]}` }];
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6, allowed_domains: ['linkedin.com'] }],
      messages,
    });
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    if (process.env.DEBUG) {
      const searches = res.content.filter(b => b.type === 'server_tool_use').map(b => JSON.stringify((b as { input: unknown }).input));
      const results = res.content.filter(b => b.type === 'web_search_tool_result').map(b => { const c = (b as { content: unknown }).content; return Array.isArray(c) ? `${c.length} results: ${c.slice(0, 3).map((r: { url?: string }) => r.url).join(' ')}` : JSON.stringify(c); });
      console.log(`  [debug ${company}] stop=${res.stop_reason} searches=${searches.join(' | ')}\n  results=${results.join(' || ')}\n  tail=${text.slice(-600).replace(/\n/g, ' ')}`);
    }
    const at = text.search(/\{\s*"people"/);
    if (at < 0) return [];
    try {
      const j = JSON.parse(text.slice(at).replace(/```\s*$/, '').trim()) as { people?: Person[] };
      return (j.people ?? []).filter(p =>
        p.name?.trim().split(/\s+/).length >= 2 &&
        /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i.test(p.url ?? '') &&
        ['high', 'medium'].includes(p.confidence) &&
        icpMatch(p.title).fit !== 'not')
        .map(p => ({ ...p, name: p.name.trim(), title: (p.title ?? '').trim(), url: p.url.replace(/\/$/, '').replace(/^https:\/\/[a-z]{2,3}\.linkedin/i, 'https://www.linkedin') }));
    } catch { return []; }
  }
  return [];
}

const { data: opps, error } = await db.from('opportunities').select('id, company, company_domain, trigger, notes, stage').neq('stage', 'Closed').order('updated_at', { ascending: false });
if (error) throw new Error(error.message);
const only = (process.env.ONLY ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const todo = opps.filter(o => only.length ? only.includes(o.company.toLowerCase()) : !(o.notes ?? '').includes(MARK)).slice(0, LIMIT);
console.log(`Open pipeline accounts: ${opps.length} · to search now: ${todo.length}`);

let added = 0, accountsWithPeople = 0, failed = 0;
async function work(o: (typeof todo)[number]) {
  try {
    const hint = [o.company_domain, o.trigger].filter(Boolean).join('; ').slice(0, 300) || 'retail or digital commerce company';
    const found = await search(o.company, hint);
    const { data: existing } = await db.from('contacts').select('full_name, linkedin_url').or(`opportunity_id.eq.${o.id},company.ilike."${o.company.replace(/["\\]/g, '')}"`);
    const names = new Set((existing ?? []).map(c => norm(c.full_name)));
    const links = new Set((existing ?? []).map(c => (c.linkedin_url || '').toLowerCase()).filter(Boolean));
    const fresh = found.filter(p => !names.has(norm(p.name)) && !links.has(p.url.toLowerCase()));
    if (fresh.length) {
      const { error: e } = await db.from('contacts').insert(fresh.map(p => ({
        company: o.company, opportunity_id: o.id, full_name: p.name, role: p.title, linkedin_url: p.url,
        source: `Found by web search (LinkedIn), ${today}`,
        notes: `Found by web search (${p.confidence} confidence): check the profile is the right person and still in the role. Email and phone not yet found.`,
      })));
      if (e) throw new Error(e.message);
      added += fresh.length; accountsWithPeople++;
    }
    const kept = (o.notes ?? '').split('\n').filter((l: string) => !l.startsWith(MARK)).join('\n');
    await db.from('opportunities').update({ notes: `${kept ? kept + '\n' : ''}${MARK} ${today}: ${fresh.length} added.` }).eq('id', o.id);
    console.log(`${fresh.length ? '✓' : '–'} ${o.company}: ${fresh.map(p => `${p.name} (${p.title})`).join('; ') || 'no confident matches'}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${o.company}: ${(e as Error).message.slice(0, 200)}`);
  }
}
for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(work));
console.log(`People added: ${added} at ${accountsWithPeople} of ${todo.length} accounts · errors: ${failed}`);
