// Quality check before switching the web-search steps to a cheaper model. Nothing is saved except the usage log.
// LinkedIn: re-runs the search for people whose link was already found (and some with none found) and compares.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { recordUsage } from './usage.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
const MODEL = process.env.TEST_MODEL || 'claude-haiku-5-5';
const N = Number(process.env.TEST_COUNT || 15);
const slug = (u: string) => (u.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1] ?? '').toLowerCase();

async function lookUp(name: string, title: string, company: string) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `Find the LinkedIn profile of ${name}${title ? `, ${title}` : ''}, at ${company}. Search linkedin.com for their name with the company.\n` +
    `Only accept a profile whose name matches and whose headline or experience shows ${company} (current or recent). ` +
    `If several people match and you cannot tell which, or none match, answer none.\n` +
    `End your reply with one line of JSON and nothing after it: {"url": "https://www.linkedin.com/in/...", "confidence": "high" | "medium" | "none"}` }];
  for (let turn = 0; turn < 3; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 2000, output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2, allowed_domains: ['linkedin.com'] }],
      messages,
    });
    await recordUsage(res, 'Model test (LinkedIn search)', `${name} · ${company}`);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    const m = text.match(/\{[^{}]*"url"[^{}]*\}\s*$/);
    try { const j = JSON.parse(m?.[0] ?? '{}'); return ['high', 'medium'].includes(j.confidence) ? String(j.url ?? '') : ''; } catch { return ''; }
  }
  return '';
}

const { data: found } = await db.from('contacts').select('full_name, role, company, linkedin_url, notes').like('notes', '%LinkedIn link found by web search%').neq('linkedin_url', '').limit(200);
const { data: none } = await db.from('contacts').select('full_name, role, company, linkedin_url, notes').like('notes', '%LinkedIn search: none found%').limit(200);
const shuffle = <T,>(a: T[]) => a.map(x => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(x => x[1]);
const sample = [...shuffle(found ?? []).slice(0, N), ...shuffle(none ?? []).slice(0, Math.ceil(N / 3))];
console.log(`Testing ${MODEL} on ${sample.length} people (${Math.min(N, (found ?? []).length)} with a link found before, the rest with none found)`);
let same = 0, different = 0, missed = 0, extra = 0, agreeNone = 0;
for (const c of sample) {
  const url = await lookUp(c.full_name, c.role, c.company);
  const before = c.linkedin_url || '';
  let verdict: string;
  if (before && url) { if (slug(before) === slug(url)) { same++; verdict = 'same link'; } else { different++; verdict = `DIFFERENT: before ${before} now ${url}`; } }
  else if (before) { missed++; verdict = 'not found this time'; }
  else if (url) { extra++; verdict = `new link found: ${url}`; }
  else { agreeNone++; verdict = 'none (same as before)'; }
  console.log(`· ${c.full_name} (${c.company}): ${verdict}`);
}
console.log(`\nResult for ${MODEL}: same link ${same} · different link ${different} · not found ${missed} · new link where none before ${extra} · none as before ${agreeNone}`);
