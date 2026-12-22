// Prints an account's scores and the saved priority lines, to check why it shows a priority (read-only).
import { createClient } from '@supabase/supabase-js';
import { mergePlaybook, scoreAccount, priorityFor } from '../src/lib/icpPlaybook.ts';
import { whoTheyAre } from '../src/lib/icp.ts';
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: pbRow } = await db.from('playbook_settings').select('data, updated_at').eq('id', 1).maybeSingle();
const pb = mergePlaybook(pbRow?.data);
console.log('Saved playbook:', pbRow?.updated_at ?? 'none', '· thresholds', JSON.stringify(pb.thresholds), '· saved thresholds', JSON.stringify((pbRow?.data as { thresholds?: unknown })?.thresholds ?? null));
const name = (process.env.ONLY || 'Amazon').toLowerCase();
const { data } = await db.from('opportunities').select('id, company, fit_score, priority, icp_score, segment, gcc_status, hiring_qa, icp_breakdown, signal:signals(fit_score), contacts:contacts!contacts_opportunity_id_fkey(role, do_not_contact)').ilike('company', `%${name}%`);
for (const o of data ?? []) {
  const ranks = ((o.contacts ?? []) as { role: string; do_not_contact?: boolean }[]).filter(c => !c.do_not_contact).map(c => whoTheyAre(c.role).rank);
  const s = scoreAccount(o as never, ranks, pb);
  console.log(`${o.company}: news fit score ${(o.signal as { fit_score?: number } | null)?.fit_score ?? o.fit_score} · band ${o.priority} · stored icp_score ${o.icp_score} · live score ${s.score} (${s.points}/${s.max}) → ${priorityFor(s.score, pb)?.name ?? 'not scored'}`);
  for (const i of s.items) console.log(`   ${i.met === null ? '-' : i.met ? '✓' : '✗'} ${i.c.label} (${i.c.points}) · ${(i.evidence || '').slice(0, 140)}`);
}
