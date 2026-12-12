import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, CircleDashed, Copy, Download, ExternalLink, Linkedin, RefreshCw, Save, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery, useTeam } from '../lib/data';
import { formatDate, timeAgo } from '../lib/format';
import type { TeamMember } from '../lib/types';
import { ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';
import { ReportRepository, totalOf, type WeekMetrics } from '../components/reportRepository';
import { FocusSourceCards, emptyCounts, useFocusSnapshot } from '../components/focusCards';
import { CONTACT_SOURCE_MEANING } from '../lib/focus';


interface Report {
  week_start: string;
  stats: { top_signals: { company: string; title: string; fit: number; service: string; url: string }[] };
  report: { summary?: string; linkedin_post_ideas?: { hook: string; outline: string }[] };
}
interface Entry {
  meetings_booked: number | null; conversions: number | null; positive_responses: number | null;
  highlights: string; lowlights: string; next_week_plan: string; updated_at?: string;
}
interface PersonEntry extends Entry { user_id: string }
interface TeamEntry extends Entry { updated_by: string | null; generated_by?: string | null; generated_at?: string | null }

const blank: Entry = { meetings_booked: null, conversions: null, positive_responses: null, highlights: '', lowlights: '', next_week_plan: '' };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (d: Date) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };
/** Pipeline accounts and contacts by focus and source, as they stand today. */
function PipelineNow({ marked, markedLabel, markedNote }: { marked: WeekMetrics | null; markedLabel: string; markedNote?: string }) {
  const snap = useFocusSnapshot();
  const m = emptyCounts();
  if (marked) Object.assign(m.focus, { 'Must win': marked.marked_must_win ?? 0, 'Hot lead': marked.marked_hot_lead ?? 0, 'Must close': marked.marked_must_close ?? 0, 'Must add to pipeline': marked.marked_must_add ?? 0 });
  return (
    <div className="card space-y-3 p-4 print:break-inside-avoid print:shadow-none">
      <h2 className="text-sm font-bold">Must win, Hot leads and sources</h2>
      <div><p className="mb-1.5 text-xs font-semibold text-gray-600">{markedLabel}</p>
        {markedNote ? <p className="text-xs text-amber-700">{markedNote}</p> : <FocusSourceCards counts={m} compact focusOnly />}</div>
      {snap.error && <ErrorNote message={snap.error} />}
      {snap.loading && <Spinner />}
      {snap.data && <>
      <p className="border-t border-line pt-3 text-xs font-bold text-gray-700">Now <span className="font-normal text-gray-500">· as of {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, whole team</span></p>
      <div><p className="mb-1.5 text-xs font-semibold text-gray-600">Pipeline accounts ({snap.data.accounts.total.toLocaleString('en-IN')})</p><FocusSourceCards counts={snap.data.accounts} compact /></div>
      <div><p className="mb-1.5 text-xs font-semibold text-gray-600">Contacts ({snap.data.contacts.total.toLocaleString('en-IN')}) · focus of their account, and how they were found</p><FocusSourceCards counts={snap.data.contacts} sourceMeaning={CONTACT_SOURCE_MEANING} compact /></div>
      </>}
    </div>
  );
}

const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const short = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const nameOf = (m?: TeamMember) => !m ? 'Someone' : m.full_name || m.email.split('@')[0].split(/[._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
const sameEntry = (a: Entry, b: Entry) => a.meetings_booked === b.meetings_booked && a.conversions === b.conversions && (a.positive_responses ?? null) === (b.positive_responses ?? null) && a.highlights === b.highlights && a.lowlights === b.lowlights && a.next_week_plan === b.next_week_plan;

/** The week's numbers, read live; per person when userId is given. */
function useWeekCounts(start: Date | null, userId: string | null) {
  // start = null: everything from the beginning.
  const from = start ? start.toISOString() : '2000-01-01T00:00:00Z', to = start ? addDays(start, 7).toISOString() : addDays(new Date(), 1).toISOString();
  return useQuery<{ received: number; signals: number; added: number; extracted: number; extractedLabel: string; sent: number | null; replied: number | null; started: number | null }>(async () => {
    let oq = supabase.from('opportunities').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to);
    if (userId) oq = oq.eq('created_by', userId);
    const [all, sig, opp] = await Promise.all([
      supabase.from('signals').select('id', { count: 'exact', head: true }).gte('fetched_at', from).lt('fetched_at', to),
      supabase.from('signals').select('id', { count: 'exact', head: true }).eq('relevant', true).gte('fetched_at', from).lt('fetched_at', to),
      oq,
    ]);
    // Contacts sent to the agency this week (for a person: on the accounts they own).
    let extracted = 0, extractedLabel = userId ? 'Sent to the agency, on accounts they own' : 'Sent to the agency for email and phone';
    const ext = await supabase.from('contacts').select('id, opportunity:opportunities!contacts_opportunity_id_fkey(owner_id)').gte('agency_sent_at', from).lt('agency_sent_at', to).limit(5000);
    if (ext.error) {
      const alt = await supabase.from('contacts').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to);
      extracted = alt.count ?? 0; extractedLabel = 'New contacts added';
    } else {
      const list = (ext.data ?? []) as unknown as { opportunity: { owner_id: string | null } | null }[];
      extracted = userId ? list.filter(c => c.opportunity?.owner_id === userId).length : list.length;
    }
    // Campaign emails marked as sent and contacts marked as replied (by the person, if one is chosen).
    const ev = async (event: string) => {
      let eq = supabase.from('campaign_events').select('id', { count: 'exact', head: true }).eq('event', event).gte('created_at', from).lt('created_at', to);
      if (userId) eq = eq.eq('user_id', userId);
      const res = await eq;
      return res.error ? null : res.count ?? 0;
    };
    const [sent, replied] = await Promise.all([ev('sent'), ev('replied')]);
    // Email campaigns started: people added to the campaign in the period.
    const cs = await supabase.from('contacts').select('id', { count: 'exact', head: true }).gte('campaign_added_at', from).lt('campaign_added_at', to);
    const started = cs.error ? null : cs.count ?? 0;
    const error = all.error ?? sig.error ?? opp.error;
    return { data: error ? null : { received: all.count ?? 0, signals: sig.count ?? 0, added: opp.count ?? 0, extracted, extractedLabel, sent, replied, started }, error };
  }, [from, userId]);
}

function Metric({ label, value, sub, children }: { label: string; value?: React.ReactNode; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="card p-4 print:break-inside-avoid print:shadow-none">
      <div className="text-xs text-[#56657a]">{label}</div>
      {children ?? <div className="mt-2 text-2xl font-bold text-[#172338]">{value}</div>}
      {sub && <div className="mt-1 text-[11px] text-[#6c788a]">{sub}</div>}
    </div>
  );
}

function NumberBox({ label, value, onChange, readOnly, sub }: { label: string; value: number | null; onChange: (v: number | null) => void; readOnly: boolean; sub: string }) {
  return (
    <Metric label={label} sub={sub}>
      {readOnly
        ? <div className="mt-2 text-2xl font-bold text-[#172338]">{value ?? '—'}</div>
        : <>
            <input type="number" min={0} className="field mt-1.5 text-2xl font-bold print:hidden" value={value ?? ''} placeholder="0" aria-label={label}
              onChange={e => onChange(e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value)) || 0))} />
            <div className="mt-2 hidden text-2xl font-bold print:block">{value ?? '—'}</div>
          </>}
    </Metric>
  );
}

function NoteBox({ label, value, onChange, readOnly, placeholder }: { label: string; value: string; onChange: (v: string) => void; readOnly: boolean; placeholder: string }) {
  return (
    <div className="card p-4 print:break-inside-avoid print:shadow-none">
      <h2 className="mb-2 text-sm font-bold">{label}</h2>
      {!readOnly && <textarea className="field min-h-[140px] print:hidden" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />}
      <p className={`${readOnly ? '' : 'hidden print:block'} whitespace-pre-wrap text-[13px] text-gray-800`}>{value || <span className="text-gray-400">Nothing added yet.</span>}</p>
    </div>
  );
}

export default function WeeklyReport() {
  const toast = useToast();
  const team = useTeam();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);
  const members = useMemo(() => [...(team.data ?? [])].sort((a, b) => (a.user_id === me ? -1 : b.user_id === me ? 1 : nameOf(a).localeCompare(nameOf(b)))), [team.data, me]);
  const memberName = (id: string | null) => nameOf(team.data?.find(t => t.user_id === id));

  const reports = useQuery<Report[]>(() => supabase.from('weekly_reports').select('week_start, stats, report').order('week_start', { ascending: false }).limit(26), []);
  const thisWeek = ymd(mondayOf(new Date()));
  // The report repository: every week's numbers (view weekly_metrics).
  const repo = useQuery<WeekMetrics[]>(() => supabase.from('weekly_metrics').select('*').order('week_start', { ascending: false }).limit(1000), []);
  const repoRows = useMemo(() => (repo.data ?? []).filter(r => r.week_start <= thisWeek), [repo.data, thisWeek]);
  const weeks = useMemo(() => [...new Set([thisWeek, ymd(addDays(fromYmd(thisWeek), -7)), ...(reports.data ?? []).map(r => r.week_start), ...repoRows.map(r => r.week_start)])].sort().reverse(), [reports.data, repoRows, thisWeek]);
  const [week, setWeek] = useState(thisWeek);
  const overall = week === 'overall';
  const start = fromYmd(overall ? thisWeek : week);
  const label = overall ? `from the beginning to ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : `${short(start)} – ${short(addDays(start, 6))} ${addDays(start, 6).getFullYear()}`;

  // Which report: 'team' (consolidated) or a person's user id. Default: your own.
  const [view, setView] = useState<string>('team');
  useEffect(() => { if (me) setView(me); }, [me]);
  const isTeam = view === 'team';
  const person = isTeam ? null : view;
  const canEdit = !overall && (isTeam || person === me);

  const people = useQuery<PersonEntry[]>(() => overall ? supabase.from('weekly_user_inputs').select('*').limit(5000) : supabase.from('weekly_user_inputs').select('*').eq('week_start', week), [week]);
  const teamRow = useQuery<TeamEntry | null>(() => overall ? Promise.resolve({ data: null, error: null }) : supabase.from('weekly_inputs').select('*').eq('week_start', week).maybeSingle(), [week]);
  const notSetUp = people.error && /weekly_user_inputs|does not exist|schema cache/i.test(people.error);

  /** Everyone's entries combined: numbers added up, notes listed by person. */
  const combined = (): Entry => {
    const list = people.data ?? [];
    const sum = (k: 'meetings_booked' | 'conversions' | 'positive_responses') => list.some(p => p[k] != null) ? list.reduce((t, p) => t + (p[k] ?? 0), 0) : null;
    const merge = (k: 'highlights' | 'lowlights' | 'next_week_plan') => list.filter(p => p[k].trim()).map(p => `${memberName(p.user_id)}:\n${p[k].trim()}`).join('\n\n');
    return { meetings_booked: sum('meetings_booked'), conversions: sum('conversions'), positive_responses: sum('positive_responses'), highlights: merge('highlights'), lowlights: merge('lowlights'), next_week_plan: merge('next_week_plan') };
  };
  const preview = isTeam && !teamRow.data;
  /** Overall: the typed-in numbers of every week added up (for one person, or everyone). */
  const overallEntry = (): Entry => {
    if (isTeam && repo.data) return { ...blank, meetings_booked: totalOf(repoRows, 'meetings_booked'), conversions: totalOf(repoRows, 'conversions'), positive_responses: totalOf(repoRows, 'positive_responses') };
    const list = (people.data ?? []).filter(p => isTeam || p.user_id === person);
    const sum = (k: 'meetings_booked' | 'conversions' | 'positive_responses') => list.some(p => p[k] != null) ? list.reduce((t, p) => t + (p[k] ?? 0), 0) : null;
    return { ...blank, meetings_booked: sum('meetings_booked'), conversions: sum('conversions'), positive_responses: sum('positive_responses') };
  };
  const savedEntry: Entry = overall ? overallEntry() : isTeam ? (teamRow.data ?? combined()) : ((people.data ?? []).find(p => p.user_id === person) ?? blank);
  const [form, setForm] = useState<Entry>(blank);
  useEffect(() => { setForm({ ...blank, ...savedEntry }); }, [view, week, people.data, teamRow.data, repo.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = canEdit && !sameEntry(form, { ...blank, ...savedEntry });
  const [saving, setSaving] = useState(false);

  const counts = useWeekCounts(overall ? null : start, person);
  const report = (reports.data ?? []).find(r => r.week_start === week);
  const submitted = (id: string) => !overall && (people.data ?? []).some(p => p.user_id === id);

  const save = async () => {
    setSaving(true);
    const { meetings_booked, conversions, positive_responses, highlights, lowlights, next_week_plan } = form;
    const now = new Date().toISOString();
    const { error } = isTeam
      ? await supabase.from('weekly_inputs').upsert({ week_start: week, meetings_booked, conversions, positive_responses, highlights, lowlights, next_week_plan, updated_by: me, updated_at: now }, { onConflict: 'week_start' })
      : await supabase.from('weekly_user_inputs').upsert({ week_start: week, user_id: me, meetings_booked, conversions, positive_responses, highlights, lowlights, next_week_plan, updated_at: now }, { onConflict: 'week_start,user_id' });
    setSaving(false);
    if (error) toast(/weekly_/.test(error.message) ? 'Run the latest SQL (010_weekly_user_inputs) in Supabase first' : 'Could not save: ' + error.message);
    else { toast(isTeam ? 'Consolidated report saved' : 'Your report is saved'); people.reload(); teamRow.reload(); repo.reload(); }
  };

  /** Builds the consolidated report from everyone's entries: numbers added up, notes listed by person. */
  const generate = async () => {
    const list = people.data ?? [];
    if (teamRow.data?.generated_at && !confirm('Generate again from the latest individual reports? This replaces the consolidated notes.')) return;
    const now = new Date().toISOString();
    const row = { week_start: week, ...combined(), updated_by: me, updated_at: now, generated_by: me, generated_at: now };
    const { error } = await supabase.from('weekly_inputs').upsert(row, { onConflict: 'week_start' });
    if (error) return toast(/generated_/.test(error.message) ? 'Run the latest SQL (010_weekly_user_inputs) in Supabase first' : 'Could not generate: ' + error.message);
    toast(`Consolidated report generated from ${list.length} report${list.length === 1 ? '' : 's'}`);
    teamRow.reload(); repo.reload();
  };

  const title = isTeam ? 'Consolidated team report' : `${memberName(person)}’s report${person === me ? ' (you)' : ''}`;

  return (
    <>
      <div className="print:hidden">
        <PageHeader eyebrow="04 · Report and review" title="Weekly Report"
          sub="Each person fills in their own week; anyone can then generate the consolidated team report and download it as a PDF. The consolidated report keeps every week in the report repository, with the overall total till date."
          actions={<>
            <select className="field py-1.5 text-xs" value={week} onChange={e => setWeek(e.target.value)} aria-label="Week">
              <option value="overall">Overall (from the beginning)</option>
              {weeks.map(w => <option key={w} value={w}>{w === thisWeek ? 'This week' : `Week of ${formatDate(w)}`}</option>)}
            </select>
            <button className="btn" onClick={() => window.print()}><Download className="h-3.5 w-3.5" /> Download PDF</button>
          </>} />

        {/* One tab per person, then the consolidated report. */}
        <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Report">
          {members.map(m => (
            <button key={m.user_id} role="tab" aria-selected={view === m.user_id} onClick={() => setView(m.user_id)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${view === m.user_id ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-line bg-white text-gray-600 hover:border-brand-500'}`}>
              {submitted(m.user_id) ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <CircleDashed className="h-3.5 w-3.5 text-gray-400" />}
              {nameOf(m)}{m.user_id === me ? ' (you)' : ''}
            </button>
          ))}
          <button role="tab" aria-selected={isTeam} onClick={() => setView('team')}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${isTeam ? 'border-navy bg-navy text-white' : 'border-line bg-white text-gray-700 hover:border-navy'}`}>
            <Users className="h-3.5 w-3.5" /> Consolidated
          </button>
        </div>
      </div>

      {notSetUp && <div className="mb-3 print:hidden"><ErrorNote message="To use personal reports, run supabase/migrations/010_weekly_user_inputs.sql in Supabase." /></div>}

      <div className="space-y-3">
        <div className="card p-5 print:shadow-none">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500"><CalendarDays className="h-3.5 w-3.5" /> Retail Intelligence Radar · {overall ? 'overall report' : 'weekly report'} · {label}</div>
          <h2 className="mt-1 text-lg font-bold text-[#172338]">{title}</h2>
          {isTeam && !overall && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-gray-600">Individual reports:</span>
              {members.map(m => (
                <span key={m.user_id} className={`rounded-full px-2 py-0.5 font-semibold ${submitted(m.user_id) ? 'bg-teal-50 text-teal-700' : 'bg-gray-100 text-gray-500'}`}>
                  {nameOf(m)} {submitted(m.user_id) ? '✓' : '· not yet'}
                </span>
              ))}
              {teamRow.data?.generated_at && <span className="text-gray-500">Generated {timeAgo(teamRow.data.generated_at)} by {memberName(teamRow.data.generated_by ?? null)}</span>}
              <button className="btn-primary ml-auto print:hidden" onClick={generate} disabled={!people.data?.length || !!notSetUp}>
                <RefreshCw className="h-3.5 w-3.5" /> {teamRow.data?.generated_at ? 'Generate again' : 'Generate consolidated report'}
              </button>
            </div>
          )}
          {overall && <p className="mt-2 text-xs text-gray-600">All activity since the radar started. Positive responses, meetings and conversions are the totals of every week's reports. Pick a week to see or edit its notes.</p>}
          {!overall && preview && (people.data ?? []).length > 0 && <p className="mt-2 text-xs text-amber-700 print:hidden">Preview built from the individual reports. Click “Generate consolidated report” to save it; you can then edit it.</p>}
          {!isTeam && !canEdit && !overall && <p className="mt-1 text-xs text-gray-500">Read only: only {memberName(person)} can change their report.</p>}
          {isTeam && !overall && report?.report.summary && <p className="mt-3 text-[13px] leading-relaxed text-gray-700">{report.report.summary}</p>}
        </div>

        {counts.error && <ErrorNote message={counts.error} />}
        <div className={`grid grid-cols-2 gap-3 ${isTeam ? 'lg:grid-cols-5 print:grid-cols-5' : 'lg:grid-cols-4 print:grid-cols-4'}`}>
          {isTeam && <Metric label="Total signals received" value={counts.loading ? '…' : counts.data?.received} sub={overall ? 'All news articles collected' : 'All news articles collected this week'} />}
          {isTeam && <Metric label="Relevant signals" value={counts.loading ? '…' : counts.data?.signals} sub="Scored as relevant retail leads" />}
          <Metric label="Added to the pipeline" value={counts.loading ? '…' : counts.data?.added} sub={isTeam ? 'New opportunities' : 'Opportunities they added'} />
          <Metric label="Contacts extracted for reach-out" value={counts.loading ? '…' : counts.data?.extracted} sub={counts.data?.extractedLabel} />
          <NumberBox label="Positive responses" value={form.positive_responses} onChange={v => setForm({ ...form, positive_responses: v })} readOnly={!canEdit} sub={isTeam ? 'Total of the individual reports' : 'Replies showing interest'} />
          <NumberBox label="Meetings booked" value={form.meetings_booked} onChange={v => setForm({ ...form, meetings_booked: v })} readOnly={!canEdit} sub={isTeam ? 'Total of the individual reports' : 'Typed in'} />
          <NumberBox label="Conversions" value={form.conversions} onChange={v => setForm({ ...form, conversions: v })} readOnly={!canEdit} sub={isTeam ? 'Total of the individual reports' : 'Typed in'} />
          {isTeam && <Metric label="Email campaigns started" value={counts.loading ? '…' : counts.data?.started ?? '—'} sub="People added to the email campaign" />}
          <Metric label="Emails marked as sent" value={counts.loading ? '…' : counts.data?.sent ?? '—'} sub={counts.data && counts.data.sent == null ? 'Run migration 014 in Supabase' : 'Email campaign, all steps'} />
          <Metric label="Marked as replied" value={counts.loading ? '…' : counts.data?.replied ?? '—'} sub="Email campaign replies" />
        </div>

        <PipelineNow
          marked={overall ? (repoRows.length ? { ...repoRows[0], marked_must_win: totalOf(repoRows, 'marked_must_win') ?? 0, marked_hot_lead: totalOf(repoRows, 'marked_hot_lead') ?? 0, marked_must_close: totalOf(repoRows, 'marked_must_close') ?? 0, marked_must_add: totalOf(repoRows, 'marked_must_add') ?? 0 } : null) : repoRows.find(r => r.week_start === week) ?? null}
          markedLabel={overall ? 'Accounts marked since the start (whole team)' : 'Accounts marked in this week (whole team)'}
          markedNote={repo.data && repo.data.length && repo.data[0].marked_must_win === undefined ? 'Run supabase/migrations/021_weekly_focus_marked.sql in Supabase to count these by week.' : undefined} />

        {!overall && <div className="grid gap-3 lg:grid-cols-3 print:grid-cols-1">
          <NoteBox label="Key highlights" value={form.highlights} onChange={v => setForm({ ...form, highlights: v })} readOnly={!canEdit} placeholder="Wins, good meetings, strong new leads…" />
          <NoteBox label="Lowlights" value={form.lowlights} onChange={v => setForm({ ...form, lowlights: v })} readOnly={!canEdit} placeholder="Lost deals, blockers, what did not work…" />
          <NoteBox label="Plan for next week" value={form.next_week_plan} onChange={v => setForm({ ...form, next_week_plan: v })} readOnly={!canEdit} placeholder="Accounts to push, meetings to book, follow-ups…" />
        </div>}

        {canEdit && (
          <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
            {savedEntry.updated_at && <span className="text-[11px] text-gray-500">Last saved {timeAgo(savedEntry.updated_at)}</span>}
            <button className="btn-primary" disabled={!dirty || saving || !!notSetUp} onClick={save}><Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : isTeam ? 'Save consolidated report' : 'Save my report'}</button>
          </div>
        )}

        {isTeam && !overall && (reports.loading ? <Spinner /> : report && (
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
                <div className="mt-2 grid gap-3 lg:grid-cols-3">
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
        ))}
        {isTeam && <ReportRepository rows={repoRows} loading={repo.loading} error={repo.error} week={week} thisWeek={thisWeek} teamSize={members.length}
          onOpen={w => { setWeek(w); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />}
        <p className="hidden text-[10px] text-gray-500 print:block">Printed {new Date().toLocaleString('en-IN')} from the Retail Intelligence Radar.</p>
      </div>
    </>
  );
}
