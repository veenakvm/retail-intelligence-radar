// Quality check: re-runs the key people search with a cheaper model on accounts where the current model
// already found people, and compares the names. Nothing is saved except the usage log.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { samePerson, searchPeople } from './peopleSearch.ts';
import { whoTheyAre } from '../src/lib/icp.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
const MODEL = process.env.TEST_MODEL || 'claude-haiku-5-5';
const N = Number(process.env.TEST_COUNT || 10);

const { data: found } = await db.from('contacts').select('full_name, role, company, opportunity_id, source').like('source', 'Found by web search%').not('opportunity_id', 'is', null).limit(3000);
const byOpp = new Map<string, { company: string; people: { name: string; role: string }[] }>();
for (const c of found ?? []) {
  const g = byOpp.get(c.opportunity_id!) ?? { company: c.company as string, people: [] as { name: string; role: string }[] };
  g.people.push({ name: c.full_name, role: c.role }); byOpp.set(c.opportunity_id!, g);
}
const pool = [...byOpp.entries()].filter(([, g]) => g.people.length >= 2).sort(() => Math.random() - 0.5).slice(0, N);
const { data: opps } = await db.from('opportunities').select('id, company_domain, trigger').in('id', pool.map(([id]) => id));
console.log(`Testing ${MODEL} on ${pool.length} accounts where people were found before`);

let before = 0, again = 0, buyersBefore = 0, buyersAgain = 0, extra = 0;
for (const [id, g] of pool) {
  const o = (opps ?? []).find(x => x.id === id);
  const hint = [o?.company_domain, o?.trigger].filter(Boolean).join('; ').slice(0, 300) || 'retail or digital commerce company';
  const now = await searchPeople(client, MODEL, g.company, hint, 'Model test (key people search)');
  const hit = g.people.filter(p => now.some(q => samePerson(p.name, q.name)));
  const buyers = g.people.filter(p => whoTheyAre(p.role).rank <= 6);
  const newOnes = now.filter(q => !g.people.some(p => samePerson(p.name, q.name)));
  before += g.people.length; again += hit.length; buyersBefore += buyers.length; buyersAgain += buyers.filter(p => hit.includes(p)).length; extra += newOnes.length;
  console.log(`\n${g.company}: ${hit.length} of ${g.people.length} found again`);
  for (const p of g.people) console.log(`   ${hit.includes(p) ? '✓' : '✗'} ${p.name} — ${p.role} [${whoTheyAre(p.role).label}]`);
  for (const q of newOnes) console.log(`   + new: ${q.name} — ${q.title} (${q.confidence}) ${q.source}`);
}
console.log(`\nResult for ${MODEL}: found again ${again} of ${before} people · buyers/champions found again ${buyersAgain} of ${buyersBefore} · new names not found before ${extra}`);
