// One-off: pick out the people named in already-scored articles (last DAYS days) without re-scoring them.
// Articles with no named person are saved as [] so they are not read again.
import Anthropic from '@anthropic-ai/sdk';
import { recordUsage } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { MODEL } from './classify.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
import { budgetAllows } from './usage.ts';
if (!(await budgetAllows('core'))) process.exit(0);
const DAYS = Number(process.env.DAYS || 30);
const BATCH = 25;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['results'],
  properties: { results: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['index', 'people'], properties: {
    index: { type: 'integer' },
    people: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'title'], properties: { name: { type: 'string' }, title: { type: 'string' } } } },
  } } } },
};
const SYSTEM = 'For each article, list every person at the named company who is NAMED in the headline or snippet, with their job title exactly as stated ("" if no title is given). Only real names written in the text; never guess or complete a name; leave out journalists, analysts and people from other companies. [] if none. Return one result per article, using its index.';

const since = new Date(Date.now() - DAYS * 86400000).toISOString();
const { data: rows, error } = await db.from('signals').select('id, title, snippet, company')
  .is('people', null).not('classified_at', 'is', null).not('company', 'is', null).gte('fetched_at', since)
  .order('fetched_at', { ascending: false }).limit(3000);
if (error) throw new Error(error.message);
console.log(`Articles to read: ${rows.length}`);

let found = 0, saved = 0, failed = 0;
for (let i = 0; i < rows.length; i += BATCH) {
  const batch = rows.slice(i, i + BATCH);
  const text = batch.map((a, j) => `<article index="${j}">\n<company>${a.company}</company>\n<headline>${a.title}</headline>\n<snippet>${(a.snippet || '').slice(0, 400)}</snippet>\n</article>`).join('\n');
  try {
    const res = await client.messages.create({
      model: MODEL, max_tokens: 8000, system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: text }],
    });
    await recordUsage(res, 'People named in news', `${batch.length} articles`);
    const out = res.content.find(b => b.type === 'text');
    if (res.stop_reason !== 'end_turn' || !out || out.type !== 'text') throw new Error(`stopped: ${res.stop_reason}`);
    const results = JSON.parse(out.text).results as { index: number; people: { name: string; title: string }[] }[];
    for (const r of results) {
      const a = batch[r.index];
      if (!a) continue;
      const named = r.people.filter(p => p.name.trim().split(/\s+/).length >= 2).map(p => ({ name: p.name.trim(), title: p.title.trim() }));
      found += named.length;
      const { error: e } = await db.from('signals').update({ people: named }).eq('id', a.id);
      if (!e) saved++;
    }
  } catch (e) {
    failed++;
    if (e instanceof Anthropic.APIError && /credit balance is too low/i.test(e.message)) throw new Error('Anthropic account is out of credit.');
    console.log(`Batch ${i / BATCH + 1} failed: ${(e as Error).message}`);
  }
}
console.log(`Articles updated: ${saved} · people named: ${found} · failed batches: ${failed}`);
