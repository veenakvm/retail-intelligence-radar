// QA hiring check: for each open pipeline account, looks for open QA, SDET, test-automation and V&V roles
// in public job posts (careers page, Naukri, Instahyre, Indeed, LinkedIn Jobs). One short, cheap search per account.
// Saves hiring_qa (Yes / No), intel.qa_hiring (count, titles, where, when, tools) and the qa_hiring_now score criterion.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { budgetAllows, recordUsage } from './usage.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
const MODEL = process.env.LINKEDIN_MODEL || process.env.PEOPLE_MODEL || 'claude-haiku-5-5';
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
const LIMIT = Number(process.env.HIRING_LIMIT || 100);
const RECHECK_DAYS = Number(process.env.RECHECK_DAYS || 30);
const only = (process.env.ONLY ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const month = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

interface Answer { hiring: 'Yes' | 'No' | ''; count: number; summary: string }
async function check(company: string, website: string): Promise<Answer | null> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `Is "${company}"${website ? ` (${website})` : ''} hiring for QA, quality engineering, SDET, test automation, performance testing or V&V roles right now (${month})?\n` +
    `Search its careers page and job boards (Naukri, Instahyre, Indeed, LinkedIn Jobs, foundit). Count only open roles at this company (not at IT services vendors or recruiters hiring for others), posted in the last 90 days.\n` +
    `Answer "Yes" with the roles found, "No" if you searched and found none, "" if you could not tell.\n` +
    `End your reply with one line of JSON and nothing after it: {"hiring": "Yes" | "No" | "", "count": 0, "summary": "e.g. 6 open roles: 4 SDET, 2 QA Automation Lead – Naukri and careers page, Dec 2026; Selenium, Appium"}` }];
  for (let turn = 0; turn < 3; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 1500, ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: Number(process.env.HIRING_SEARCHES || 3) }],
      messages,
    });
    await recordUsage(res, 'QA hiring check (web search)', company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    const m = text.match(/\{[^{}]*"hiring"[^{}]*\}\s*$/);
    if (!m) return null;
    try {
      const j = JSON.parse(m[0]) as Partial<Answer>;
      const hiring = j.hiring === 'Yes' || j.hiring === 'No' ? j.hiring : '';
      return { hiring, count: Number(j.count) || 0, summary: String(j.summary ?? '').trim().slice(0, 400) };
    } catch { return null; }
  }
  return null;
}

type Opp = { id: string; company: string; company_website: string | null; priority: string; icp_score: number | null; hiring_qa: string | null; intel: Record<string, string> | null; icp_breakdown: Record<string, unknown> | null; enriched_at: string | null };
const { data, error } = await db.from('opportunities').select('id, company, company_website, priority, icp_score, hiring_qa, intel, icp_breakdown, enriched_at').neq('stage', 'Closed');
if (error) throw new Error(error.message.includes('intel') ? 'Run supabase/migrations/025_playbook_and_intel.sql first' : error.message);
// Accounts with a Yes / No answer are skipped for RECHECK_DAYS; "could not tell" ones are tried again.
const fresh = (o: Opp) => { const at = (o.intel as { qa_hiring_checked_at?: string } | null)?.qa_hiring_checked_at; return !!at && (o.hiring_qa === 'Yes' || o.hiring_qa === 'No') && Date.now() - Date.parse(at) < RECHECK_DAYS * 86400e3; };
const todo = (data as Opp[])
  .filter(o => only.length ? only.some(x => o.company.toLowerCase().includes(x)) : !fresh(o))
  .sort((a, b) => (b.icp_score ?? -1) - (a.icp_score ?? -1) || ({ High: 0, Medium: 1, Low: 2 } as Record<string, number>)[a.priority] - ({ High: 0, Medium: 1, Low: 2 } as Record<string, number>)[b.priority])
  .slice(0, LIMIT);
console.log(`Open accounts: ${data.length} · to check now: ${todo.length}`);

let yes = 0, no = 0, unknown = 0, failed = 0, stop = false;
for (let i = 0; i < todo.length && !stop; i += 4) {
  if (!(await budgetAllows('search'))) { console.log('Stopped: this month’s AI budget for web searches is used up (see Usage & cost).'); break; }
  await Promise.all(todo.slice(i, i + 4).map(async o => {
    try {
      const a = await check(o.company, o.company_website ?? '');
      if (!a) { failed++; console.log(`– ${o.company}: no answer`); return; }
      const now = new Date().toISOString();
      const intel = { ...(o.intel ?? {}), qa_hiring: a.hiring === 'Yes' ? a.summary : a.hiring === 'No' ? `No open QA roles found (${month})` : '', qa_hiring_checked_at: now };
      const patch: Record<string, unknown> = { intel };
      if (a.hiring) {
        patch.hiring_qa = a.hiring;
        patch.icp_breakdown = { ...(o.icp_breakdown ?? {}), qa_hiring_now: { met: a.hiring === 'Yes', evidence: (a.hiring === 'Yes' ? a.summary : `No open QA roles found (${month})`).slice(0, 300) } };
      }
      const { error: e } = await db.from('opportunities').update(patch).eq('id', o.id);
      if (e) throw new Error(e.message);
      if (a.hiring === 'Yes') yes++; else if (a.hiring === 'No') no++; else unknown++;
      console.log(`${a.hiring === 'Yes' ? '✓' : a.hiring === 'No' ? '·' : '?'} ${o.company}: ${a.hiring || 'could not tell'}${a.hiring === 'Yes' ? ` – ${a.summary}` : ''}`);
    } catch (e) {
      failed++; const msg = (e as Error).message; console.log(`✗ ${o.company}: ${msg.slice(0, 160)}`);
      if (/credit balance is too low/i.test(msg)) { stop = true; console.log('Stopping: the Anthropic account is out of credit.'); }
    }
  }));
}
console.log(`QA hiring checked: ${yes} hiring · ${no} not hiring · ${unknown} could not tell · ${failed} failed`);
