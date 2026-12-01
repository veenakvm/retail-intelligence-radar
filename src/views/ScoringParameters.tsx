import { useEffect, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { timeAgo } from '../lib/format';
import { ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';

interface Param { id?: string; name: string; description: string; weight: number; sort_order: number; active: boolean; updated_at?: string }
const blankRow = (i: number): Param => ({ name: '', description: '', weight: 0, sort_order: i, active: true });

/** The parameters every fit score is built from, and how much each one counts. */
export default function ScoringParameters() {
  const toast = useToast();
  const saved = useQuery<Param[]>(() => supabase.from('scoring_parameters').select('*').order('sort_order'), []);
  const [rows, setRows] = useState<Param[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const list = saved.data ?? [];
    setRows([...list, ...[0, 1, 2].map(i => blankRow(list.length + i + 1))]);
    setRemoved([]);
  }, [saved.data]);
  const notSetUp = saved.error && /scoring_parameters|does not exist|schema cache/i.test(saved.error);
  const filled = rows.filter(r => r.name.trim());
  const total = filled.filter(r => r.active).reduce((t, r) => t + (r.weight || 0), 0);
  const set = (i: number, patch: Partial<Param>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async (apply: boolean) => {
    setBusy(true);
    const payload = filled.map((r, i) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), description: r.description.trim(), weight: Math.max(0, Math.min(100, Math.round(r.weight || 0))), sort_order: i + 1, active: r.active, updated_at: new Date().toISOString() }));
    if (removed.length) {
      const { error } = await supabase.from('scoring_parameters').delete().in('id', removed);
      if (error) { setBusy(false); return toast('Could not save: ' + error.message); }
    }
    const { error } = await supabase.from('scoring_parameters').upsert(payload);
    if (error) { setBusy(false); return toast('Could not save: ' + error.message); }
    if (apply) {
      const { data, error: e } = await supabase.rpc('radar_recompute_scores');
      setBusy(false);
      toast(e ? 'Saved, but could not recalculate: ' + e.message : `Saved and applied: ${data ?? 0} news scores recalculated, pipeline priorities updated`);
    } else { setBusy(false); toast('Scoring parameters saved: new news and account lookups use them'); }
    saved.reload();
  };

  const last = (saved.data ?? []).map(r => r.updated_at).filter(Boolean).sort().pop();

  return (
    <>
      <PageHeader eyebrow="Admin" title="Scoring parameters"
        sub="Every fit score is built from these parameters. The AI rates each one 0–10 for an article or account; the score is the weighted average. Change a weight, add a parameter, or switch one off." />
      {notSetUp && <ErrorNote message="Run supabase/migrations/012_scoring_stages_campaigns.sql in Supabase to set this up." />}
      {saved.error && !notSetUp && <ErrorNote message={saved.error} />}
      {saved.loading ? <Spinner /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead>
              <tr><th className="th w-10">#</th><th className="th w-[26%]">Parameter</th><th className="th">What it means</th><th className="th w-28">Weight</th><th className="th w-20">Used</th><th className="th w-12"></th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id ?? `new-${i}`} className={!r.active ? 'opacity-50' : ''}>
                  <td className="td text-xs text-gray-500">{i + 1}</td>
                  <td className="td"><input className="field py-1.5 text-sm font-semibold" value={r.name} onChange={e => set(i, { name: e.target.value })} placeholder="Add a parameter…" aria-label={`Parameter ${i + 1}`} /></td>
                  <td className="td"><input className="field py-1.5 text-xs" value={r.description} onChange={e => set(i, { description: e.target.value })} placeholder="What the AI should look for" aria-label={`Meaning of parameter ${i + 1}`} /></td>
                  <td className="td">
                    <div className="flex items-center gap-1.5">
                      <input type="number" min={0} max={100} className="field w-20 py-1.5 text-sm" value={r.weight || ''} placeholder="0" onChange={e => set(i, { weight: Number(e.target.value) || 0 })} aria-label={`Weight of parameter ${i + 1}`} />
                      {total > 0 && r.active && r.weight > 0 && <span className="text-[10px] text-gray-500">{Math.round(100 * r.weight / total)}%</span>}
                    </div>
                  </td>
                  <td className="td"><input type="checkbox" className="accent-brand-500" checked={r.active} onChange={e => set(i, { active: e.target.checked })} aria-label={`Use parameter ${i + 1}`} /></td>
                  <td className="td">
                    {r.name && <button className="rounded p-1 text-gray-400 hover:text-red-600" aria-label={`Remove ${r.name}`} onClick={() => { if (r.id) setRemoved(x => [...x, r.id!]); setRows(rs => rs.filter((_, j) => j !== i)); }}><Trash2 className="h-4 w-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-3 text-xs">
            <button className="btn" onClick={() => setRows(rs => [...rs, blankRow(rs.length + 1)])}><Plus className="h-3.5 w-3.5" /> Add row</button>
            <span className={total === 100 ? 'text-teal-700' : 'text-amber-700'}>Total weight: <b>{total}</b>{total !== 100 ? ' (weights are relative; 100 is easiest to read)' : ''}</span>
            {last && <span className="text-gray-500">Last changed {timeAgo(last)}</span>}
            <span className="ml-auto flex gap-2">
              <button className="btn" disabled={busy || !!notSetUp} onClick={() => save(false)}><Save className="h-3.5 w-3.5" /> Save</button>
              <button className="btn-primary" disabled={busy || !!notSetUp} onClick={() => save(true)}><RefreshCw className="h-3.5 w-3.5" /> Save and apply to existing scores</button>
            </span>
          </div>
        </div>
      )}
      <div className="mt-3 space-y-1 text-[11px] text-[#6c788a]">
        <p><b>How a score is worked out:</b> the AI rates each parameter 0–10 from the news article or the account lookup. Score = sum of (weight × rating ÷ 10) ÷ sum of the weights of the parameters it could rate × 100. A parameter the source says nothing about is left out instead of counting as zero.</p>
        <p><b>Save</b> applies to new articles and account lookups. <b>Save and apply</b> also recalculates scores already rated with parameters (instantly, no AI cost) and updates pipeline priorities (51+ High, 30–50 Medium, 29 and below Low). Scores from before parameters were introduced change only when the item is scored again.</p>
      </div>
    </>
  );
}
