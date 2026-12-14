// For each open pipeline account, finds the people who decide on or champion algoQA (AlgoShack ICP for
// retail and digital commerce) through a web search limited to linkedin.com, and saves them as contacts
// on the opportunity with their LinkedIn link, marked "found by web search: check". LinkedIn is never read.
import Anthropic from '@anthropic-ai/sdk';
import { budgetAllows } from './usage.ts';
import { createClient } from '@supabase/supabase-js';
import { norm, samePerson, searchPeople } from './peopleSearch.ts';
import { lookUpLinkedIn } from './linkedinLookup.ts';
const LINKEDIN_MODEL = process.env.LINKEDIN_MODEL || 'claude-haiku-5-5';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = new Anthropic();
// PEOPLE_MODEL (GitHub variable) sets the model for this search. Haiku is the default: in a test on 10
// accounts it found 10 of 13 known buyers again plus new tech leaders, at a small fraction of Sonnet's cost.
const MODEL = process.env.PEOPLE_MODEL || 'claude-haiku-5-5';
const LIMIT = Number(process.env.ACCOUNT_LIMIT || 80);
const MARK = 'ICP people web search v2';
const OLD_MARK = 'ICP people web search';
const today = new Date().toISOString().slice(0, 10);
// PEOPLE_COUNTRY: only people based in this country (default India); 'any' for everywhere.
const COUNTRY = /^(any|all)$/i.test(process.env.PEOPLE_COUNTRY ?? '') ? '' : (process.env.PEOPLE_COUNTRY || 'India');
const search = (company: string, hint: string) => searchPeople(client, MODEL, company, hint, undefined, COUNTRY);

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
const todo = opps.filter(o => only.length ? only.some(x => o.company.toLowerCase() === x || o.company.toLowerCase().includes(x)) : !(o.notes ?? '').includes(MARK) && (process.env.ALL_ACCOUNTS || o.priority !== 'Low')).slice(0, LIMIT);
console.log(`Open pipeline accounts: ${opps.length} · to search now: ${todo.length} · people based in: ${COUNTRY || 'any country'}`);

// REMOVE_NAMES: people to delete first (wrong person, deceased, based abroad), e.g. "Darshan Mehta, Robert Galvin".
// Only web-found contacts the team has not worked on (no email, phone, campaign or agency export) are deleted.
const removeNames = (process.env.REMOVE_NAMES ?? '').split(',').map(x => x.trim()).filter(Boolean);
if (removeNames.length && todo.length) {
  for (const o of todo) {
    const { data: cs } = await db.from('contacts').select('id, full_name, email, phone, campaign_status, agency_sent_at, source').or(`opportunity_id.eq.${o.id},company.ilike."${o.company.replace(/["\\]/g, '')}"`);
    for (const c of cs ?? []) {
      if (!removeNames.some(n => samePerson(n, c.full_name))) continue;
      if (c.email || c.phone || c.campaign_status || c.agency_sent_at) { console.log(`  kept ${c.full_name} (${o.company}): already worked on; delete by hand if wrong`); continue; }
      const { error: de } = await db.from('contacts').delete().eq('id', c.id);
      console.log(de ? `  could not delete ${c.full_name}: ${de.message}` : `  deleted ${c.full_name} (${o.company})`);
    }
  }
}

let added = 0, accountsWithPeople = 0, failed = 0;
async function work(o: (typeof todo)[number]) {
  try {
    const hint = [o.company_domain, o.trigger].filter(Boolean).join('; ').slice(0, 300) || 'retail or digital commerce company';
    const found = await search(o.company, hint);
    const { data: existing } = await db.from('contacts').select('full_name, linkedin_url').or(`opportunity_id.eq.${o.id},company.ilike."${o.company.replace(/["\\]/g, '')}"`);
    const names = new Set((existing ?? []).map(c => norm(c.full_name)));
    const links = new Set((existing ?? []).map(c => (c.linkedin_url || '').toLowerCase()).filter(Boolean));
    const known = (existing ?? []).map(c => c.full_name);
    const fresh = found.filter(p => !removeNames.some(n => samePerson(n, p.name))).filter(p => !names.has(norm(p.name)) && !known.some(k => samePerson(k, p.name)) && !(p.url && links.has(p.url.toLowerCase())));
    // Each new person gets their LinkedIn profile link straight away (the agency needs it to find email and phone).
    for (const p of fresh) {
      if (p.url) continue;
      try {
        const r = await lookUpLinkedIn(client, LINKEDIN_MODEL, p.name, p.title, o.company);
        if (r.url && !links.has(r.url.toLowerCase())) { p.url = r.url; if (!p.location) p.location = r.location; }
      } catch { /* leave without a link; find-linkedin tries again later */ }
    }
    if (fresh.length) {
      const { error: e } = await db.from('contacts').insert(fresh.map(p => ({
        company: o.company, opportunity_id: o.id, full_name: p.name, role: p.title, linkedin_url: p.url, location: p.location,
        source: `Found by web search, ${today}`,
        notes: `Found by web search (${p.confidence} confidence) on ${p.source}. Check they are still in the role. Email and phone not yet found.`,
      })));
      if (e) throw new Error(e.message);
      added += fresh.length; accountsWithPeople++;
    }
    const kept = (o.notes ?? '').split('\n').filter((l: string) => !l.startsWith(OLD_MARK)).join('\n');
    await db.from('opportunities').update({ notes: `${kept ? kept + '\n' : ''}${MARK} ${today}: ${fresh.length} added.` }).eq('id', o.id);
    console.log(`${fresh.length ? '✓' : '–'} ${o.company}: ${fresh.map(p => `${p.name} (${p.title})${p.url ? ' · LinkedIn' : ''}${p.location ? ' · ' + p.location : ''}`).join('; ') || 'no confident matches'}`);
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
