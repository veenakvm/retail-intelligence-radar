// One-off: set the priority of every pipeline opportunity from its signal's fit score
// (51+ High, 30–50 Medium, 29 and below Low). Opportunities added by hand without a signal are left as they are.
import { createClient } from '@supabase/supabase-js';
import { priorityForScore } from '../src/lib/icp.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data, error } = await db.from('opportunities').select('id, company, priority, signal:signals(fit_score)').not('signal_id', 'is', null);
if (error) throw new Error(error.message);
let changed = 0;
for (const o of data as unknown as { id: string; company: string; priority: string; signal: { fit_score: number | null } | null }[]) {
  if (o.signal?.fit_score == null) continue;
  const p = priorityForScore(o.signal.fit_score);
  if (p === o.priority) continue;
  const { error: e } = await db.from('opportunities').update({ priority: p }).eq('id', o.id);
  if (e) console.log(`✗ ${o.company}: ${e.message}`); else { changed++; console.log(`${o.company}: ${o.priority} → ${p} (score ${o.signal.fit_score})`); }
}
console.log(`Priorities updated: ${changed} of ${data.length}`);
