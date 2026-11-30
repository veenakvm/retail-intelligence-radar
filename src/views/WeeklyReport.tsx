import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Copy, Download, ExternalLink, Linkedin, Save } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery, useTeam } from '../lib/data';
import { formatDate, timeAgo } from '../lib/format';
import { ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';

interface Stats {
  open_by_stage: Record<string, number>; new_opportunities: number; new_auto: number;
  stalled: { company: string; stage: string; owner: string; days_idle: number }[];
  won: string[]; lost: { company: string; category: string; lesson: string }[];
  new_signals: number; top_signals: { company: string; title: string; fit: number; service: string; url: string }[];
}
interface Report {
  headline?: string; summary?: string; highlights?: string[]; attention_needed?: string[];
  recommended_actions?: string[]; linkedin_post_ideas?: { hook: string; outline: string }[];
}
interface WeeklyRow { id: string; week_start: string; stats: Stats; report: Report; created_at: string }
interface Inputs {
  week_start: string; meetings_booked: number | null; conversions: number | null;
  highlights: string; lowlights: string; next_week_plan: string; updated_by: string | null; updated_at: string;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (d: Date) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const short = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Counts for one week, read live from the data. */
function useWeekCounts(start: Date) {
  const from = start.toISOString(), to = addDays(start, 7).toISOString();
  return useQuery<{ signals: number; added: number; extracted: number; extractedLabel: string }>(async () => {
    const [sig, opp] = await Promise.all([
      supabase.from('signals').select('id', { count: 'exact', head: true }).eq('relevant', true).gte('fetched_at', from).lt('fetched_at', to),
      supabase.from('opportunities').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to),
    ]);
    let ext = await supabase.from('contacts').select('id', { count: 'exact', head: true }).gte('agency_sent_at', from).lt('agency_sent_at', to);
    let extractedLabel = 'Sent to the agency for email and phone';
    if (ext.error) {
      ext = await supabase.from('contacts').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to);
      extractedLabel = 'New contacts added';
    }
    const error = sig.error ?? opp.error ?? ext.error;
    return { data: error ? null : { signals: sig.count ?? 0, added: opp.count ?? 0, extracted: ext.count ?? 0, extractedLabel }, error };
  }, [from]);
}

function Metric({ label, value, sub, children }: { label: string; value?: React.ReactNode; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="card p-4 print:break-inside-avoid print:border print:shadow-none">
      <div className="text-xs text-[#56657a]">{label}</div>
      {children ?? <div className="mt-2 text-2xl font-bold text-[#172338]">{value}</div>}
      {sub && <div className="mt-1 text-[11px] text-[#6c788a]">{sub}</div>}
    </div>
  );
}

function NoteBox({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="card p-4 print:break-inside-avoid print:shadow-none">
      <h2 className="mb-2 text-sm font-bold">{label}</h2>
      <textarea className="field min-h-[120px] print:hidden" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
      <p className="hidden whitespace-pre-wrap text-[13px] text-gray-800 print:block">{value || '—'}</p>
    </div>
  );
}

export default function WeeklyReport() {
  const toast = useToast();
  const team = useTeam();
  const reports = useQuery<WeeklyRow[]>(() => supabase.from('weekly_reports').select('*').order('week_start', { ascending: false }).limit(26), []);

  // Weeks to choose from: this week, last week, and every week with an AI report.
  const thisWeek = ymd(mondayOf(new Date()));
  const weeks = useMemo(() => {
    const all = new Set([thisWeek, ymd(addDays(fromYmd(thisWeek), -7)), ...(reports.data ?? []).map(r => r.week_start)]);
    return [...all].sort().reverse();
  }, [reports.data, thisWeek]);
  const [week, setWeek] = useState(thisWeek);
  const start = fromYmd(week);
  const label = `${short(start)} – ${short(addDays(start, 6))} ${addDays(start, 6).getFullYear()}`;

  const counts = useWeekCounts(start);
  const report = (reports.data ?? []).find(r => r.week_start === week);

  // Team entries for the week.
  const empty: Inputs = { week_start: week, meetings_booked: null, conversions: null, highlights: '', lowlights: '', next_week_plan: '', updated_by: null, updated_at: '' };
  const saved = useQuery<Inputs | null>(() => supabase.from('weekly_inputs').select('*').eq('week_start', week).maybeSingle(), [week]);
  const [form, setForm] = useState<Inputs>(empty);
  useEffect(() => { setForm(saved.data ?? { ...empty, week_start: week }); }, [saved.data, week]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(form) !== JSON.stringify(saved.data ?? { ...empty, week_start: week });
  const [saving, setSaving] = useState(false);
  const notSetUp = saved.error && /weekly_inputs|does not exist|schema cache/i.test(saved.error);
  const who = (id: string | null) => { const m = team.data?.find(t => t.user_id === id); return m ? m.full_name || m.email.split('@')[0] : 'someone'; };

  const save = async () => {
    setSaving(true);
    const { week_start, meetings_booked, conversions, highlights, lowlights, next_week_plan } = form;
    const { data: me } = await supabase.auth.getUser();
    const { error } = await supabase.from('weekly_inputs').upsert({ week_start, meetings_booked, conversions, highlights, lowlights, next_week_plan, updated_by: me.user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'week_start' });
    setSaving(false);
    if (error) toast(/weekly_inputs/.test(error.message) ? 'Run supabase/migrations/009_weekly_inputs.sql in Supabase first' : 'Could not save: ' + error.message);
    else { toast('Weekly report saved'); saved.reload(); }
  };
  const num = (v: string) => (v === '' ? null : Math.max(0, Math.floor(Number(v)) || 0));

  return (
    <>
      <div className="print:hidden">
        <PageHeader eyebrow="04 · Report and review" title="Weekly Report"
          sub="The week’s numbers, plus meetings, conversions, highlights, lowlights and next week’s plan typed in by the team."
          actions={<>
            <select className="field py-1.5 text-xs" value={week} onChange={e => setWeek(e.target.value)} aria-label="Week">
              {weeks.map(w => <option key={w} value={w}>{w === thisWeek ? 'This week' : `Week of ${formatDate(w)}`}</option>)}
            </select>
            <button className="btn" onClick={() => window.print()}><Download className="h-3.5 w-3.5" /> Download PDF</button>
          </>} />
      </div>

      <div className="space-y-3">
        <div className="card p-5 print:shadow-none">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500"><CalendarDays className="h-3.5 w-3.5" /> Retail Intelligence Radar · weekly report</div>
          <h2 className="mt-1 text-lg font-bold text-[#172338]">{label}</h2>
          {report?.report.summary && <p className="mt-2 text-[13px] leading-relaxed text-gray-700">{report.report.summary}</p>}
        </div>

        {notSetUp && <div className="print:hidden"><ErrorNote message="To type in meetings, conversions and notes, run supabase/migrations/009_weekly_inputs.sql in Supabase." /></div>}
        {counts.error && <ErrorNote message={counts.error} />}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 print:grid-cols-5">
          <Metric label="New signals" value={counts.loading ? '…' : counts.data?.signals} sub="Relevant retail news collected" />
          <Metric label="Added to the pipeline" value={counts.loading ? '…' : counts.data?.added} sub="New opportunities" />
          <Metric label="Contacts extracted for reach-out" value={counts.loading ? '…' : counts.data?.extracted} sub={counts.data?.extractedLabel} />
          <Metric label="Meetings booked" sub="Typed in by the team">
            <input type="number" min={0} className="field mt-1.5 text-2xl font-bold print:hidden" value={form.meetings_booked ?? ''} onChange={e => setForm({ ...form, meetings_booked: num(e.target.value) })} placeholder="0" aria-label="Meetings booked" />
            <div className="mt-2 hidden text-2xl font-bold print:block">{form.meetings_booked ?? '—'}</div>
          </Metric>
          <Metric label="Conversions" sub="Typed in by the team">
            <input type="number" min={0} className="field mt-1.5 text-2xl font-bold print:hidden" value={form.conversions ?? ''} onChange={e => setForm({ ...form, conversions: num(e.target.value) })} placeholder="0" aria-label="Conversions" />
            <div className="mt-2 hidden text-2xl font-bold print:block">{form.conversions ?? '—'}</div>
          </Metric>
        </div>

        <div className="grid gap-3 lg:grid-cols-3 print:grid-cols-1">
          <NoteBox label="Key highlights" value={form.highlights} onChange={v => setForm({ ...form, highlights: v })} placeholder="Wins, good meetings, strong new leads…" />
          <NoteBox label="Lowlights" value={form.lowlights} onChange={v => setForm({ ...form, lowlights: v })} placeholder="Lost deals, blockers, what did not work…" />
          <NoteBox label="Plan for next week" value={form.next_week_plan} onChange={v => setForm({ ...form, next_week_plan: v })} placeholder="Accounts to push, meetings to book, follow-ups…" />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
          {saved.data?.updated_at && <span className="text-[11px] text-gray-500">Last saved {timeAgo(saved.data.updated_at)} by {who(saved.data.updated_by)}</span>}
          <button className="btn-primary" disabled={!dirty || saving || !!notSetUp} onClick={save}><Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save'}</button>
        </div>

        {reports.loading ? <Spinner /> : report && (
          <>
            {report.stats.top_signals.length > 0 && (
              <div className="card p-4 print:break-inside-avoid print:shadow-none">
                <h2 className="mb-2 text-sm font-bold">Top signals of the week</h2>
                <ul className="divide-y divide-line">
                  {report.stats.top_signals.map((s, i) => (
                    <li key={i} className="flex items-start justify-between gap-3 py-2 text-[13px]">
                      <span><b>{s.company}</b> · {s.title}{s.service ? <span className="text-gray-500"> · {s.service}</span> : null}</span>
                      <span className="flex shrink-0 items-center gap-2 text-xs"><span className="font-bold text-brand-600">{s.fit}</span>
                        <a href={s.url} target="_blank" rel="noreferrer" aria-label="Open article" className="print:hidden"><ExternalLink className="h-3.5 w-3.5 text-gray-400 hover:text-brand-600" /></a></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(report.report.linkedin_post_ideas ?? []).length > 0 && (
              <div className="card p-4 print:hidden">
                <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold"><Linkedin className="h-4 w-4 text-[#0a66c2]" /> LinkedIn post ideas</h2>
                <p className="mb-3 text-[11px] text-gray-500">Drafted from the week’s retail trends. Check facts and add your own view before posting.</p>
                <div className="grid gap-3 lg:grid-cols-3">
                  {report.report.linkedin_post_ideas!.map((p, i) => (
                    <div key={i} className="flex flex-col rounded-xl border border-line p-3 text-[13px]">
                      <p className="font-semibold">{p.hook}</p>
                      <p className="mt-1 flex-1 text-gray-700">{p.outline}</p>
                      <button className="btn mt-3 self-start" onClick={async () => {
                        try { await navigator.clipboard.writeText(`${p.hook}\n\n${p.outline}`); toast('Copied'); } catch { toast('Could not copy'); }
                      }}><Copy className="h-3.5 w-3.5" /> Copy</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        <p className="hidden text-[10px] text-gray-500 print:block">Printed {new Date().toLocaleString('en-IN')} from the Retail Intelligence Radar.</p>
      </div>
    </>
  );
}
