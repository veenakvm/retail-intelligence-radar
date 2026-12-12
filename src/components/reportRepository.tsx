import { Download, FolderOpen } from 'lucide-react';
import { downloadCsv, formatDate } from '../lib/format';
import { ErrorNote, Spinner } from './ui';

/** One week of the report repository (view weekly_metrics). */
export interface WeekMetrics {
  week_start: string;
  signals_received: number; relevant_signals: number; added_to_pipeline: number; contacts_extracted: number;
  positive_responses: number | null; meetings_booked: number | null; conversions: number | null;
  emails_sent: number; emails_replied: number; reports_submitted: number; consolidated_at: string | null; has_notes: boolean;
  campaigns_started?: number; accounts_from_crm?: number; accounts_manual?: number; accounts_public?: number;
  contacts_added?: number; contacts_from_crm?: number; contacts_manual?: number; contacts_public?: number;
  marked_must_win?: number; marked_hot_lead?: number; marked_must_close?: number; marked_must_add?: number;
}

export const METRICS: { key: keyof WeekMetrics; label: string }[] = [
  { key: 'signals_received', label: 'Total signals received' },
  { key: 'relevant_signals', label: 'Relevant signals' },
  { key: 'added_to_pipeline', label: 'Added to the pipeline' },
  { key: 'accounts_from_crm', label: '· of which uploaded from CRM' },
  { key: 'accounts_manual', label: '· of which manually added' },
  { key: 'accounts_public', label: '· of which sourced from public domain' },
  { key: 'marked_must_win', label: '🏆 Accounts marked Must win' },
  { key: 'marked_hot_lead', label: '🔥 Accounts marked Hot lead' },
  { key: 'marked_must_close', label: '🎯 Accounts marked Must close' },
  { key: 'marked_must_add', label: '➕ Accounts marked Must add to pipeline' },
  { key: 'contacts_added', label: 'Contacts added' },
  { key: 'contacts_from_crm', label: '· of which uploaded from CRM' },
  { key: 'contacts_manual', label: '· of which manually added' },
  { key: 'contacts_public', label: '· of which sourced from public domain' },
  { key: 'contacts_extracted', label: 'Contacts extracted for reach-out' },
  { key: 'campaigns_started', label: 'Email campaigns started (people added)' },
  { key: 'emails_sent', label: 'Emails marked as sent' },
  { key: 'emails_replied', label: 'Marked as replied' },
  { key: 'positive_responses', label: 'Positive responses' },
  { key: 'meetings_booked', label: 'Meetings booked' },
  { key: 'conversions', label: 'Conversions' },
];

const n = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString('en-IN'));
export const totalOf = (rows: WeekMetrics[], key: keyof WeekMetrics) => {
  const vals = rows.map(r => r[key]).filter(v => v != null) as number[];
  return vals.length ? vals.reduce((t, v) => t + Number(v), 0) : null;
};
const weekLabel = (w: string) => { const d = new Date(w + 'T00:00:00'); const e = new Date(d); e.setDate(e.getDate() + 6); return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${e.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`; };

/** Selected week next to the overall total, then every week of the repository. */
export function ReportRepository({ rows, loading, error, week, thisWeek, teamSize, onOpen }: {
  rows: WeekMetrics[]; loading: boolean; error: string | null; week: string; thisWeek: string; teamSize: number; onOpen: (w: string) => void;
}) {
  if (error) return <ErrorNote message={/weekly_metrics|does not exist|schema cache/i.test(error) ? 'To see the report repository, run supabase/migrations/015_weekly_metrics.sql in Supabase.' : error} />;
  if (loading) return <Spinner />;
  const compareWeek = week === 'overall' ? thisWeek : week;
  const cur = rows.find(r => r.week_start === compareWeek);
  const exportCsv = () => downloadCsv(`weekly-report-repository-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Week starting', 'Week', ...METRICS.map(m => m.label), 'Individual reports submitted', 'Consolidated report generated'],
    [...rows.map(r => [r.week_start, weekLabel(r.week_start), ...METRICS.map(m => r[m.key] as number | null), r.reports_submitted, r.consolidated_at ? r.consolidated_at.slice(0, 10) : '']),
      ['Overall till date', '', ...METRICS.map(m => totalOf(rows, m.key)), '', '']]);

  return (
    <>
      <div className="card p-4 print:break-inside-avoid print:shadow-none">
        <h2 className="mb-2 text-sm font-bold">{compareWeek === thisWeek ? 'Current week' : 'Selected week'} and overall till date</h2>
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-xs text-gray-500">
            <th className="py-1.5 font-semibold">Measure</th>
            <th className="py-1.5 text-right font-semibold">{compareWeek === thisWeek ? 'This week' : 'Week of ' + formatDate(compareWeek)}<div className="font-normal">{weekLabel(compareWeek)}</div></th>
            <th className="py-1.5 text-right font-semibold">Overall till date<div className="font-normal">{rows.length ? `since ${formatDate(rows[rows.length - 1].week_start)}` : ''}</div></th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {METRICS.map(m => (
              <tr key={m.key}><td className="py-1.5">{m.label}</td><td className="py-1.5 text-right font-semibold">{n(cur ? cur[m.key] : m.key.startsWith('positive') || m.key === 'meetings_booked' || m.key === 'conversions' ? null : 0)}</td><td className="py-1.5 text-right font-bold">{n(totalOf(rows, m.key))}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-4 print:break-before-page print:shadow-none">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold">Report repository</h2>
          <span className="text-xs text-gray-500">Every week since the radar started ({rows.length} weeks). Numbers come from the live data; responses, meetings and conversions from the weekly reports.</span>
          <button className="btn ml-auto print:hidden" onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> Download CSV</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-xs">
            <thead><tr className="text-left text-gray-500">
              <th className="py-2 pr-2">Week</th>
              {METRICS.map(m => <th key={m.key} className="py-2 pr-2 text-right font-semibold">{m.label}</th>)}
              <th className="py-2 pr-2 text-right">Reports in</th><th className="py-2 print:hidden"></th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map(r => (
                <tr key={r.week_start} className={r.week_start === compareWeek ? 'bg-brand-50/40' : ''}>
                  <td className="whitespace-nowrap py-2 pr-2 font-semibold">{weekLabel(r.week_start)}{r.week_start === thisWeek && <span className="ml-1 text-[10px] font-normal text-brand-600">this week</span>}</td>
                  {METRICS.map(m => <td key={m.key} className="py-2 pr-2 text-right">{n(r[m.key])}</td>)}
                  <td className="py-2 pr-2 text-right">{r.reports_submitted}{teamSize ? ` of ${teamSize}` : ''}{r.consolidated_at ? ' ✓' : ''}</td>
                  <td className="py-2 text-right print:hidden"><button className="btn py-1" onClick={() => onOpen(r.week_start)}><FolderOpen className="h-3.5 w-3.5" /> Open</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-line font-bold">
              <td className="py-2 pr-2">Overall till date</td>
              {METRICS.map(m => <td key={m.key} className="py-2 pr-2 text-right">{n(totalOf(rows, m.key))}</td>)}
              <td /><td className="print:hidden" />
            </tr></tfoot>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-gray-500">✓ = consolidated report generated for that week. Open a week to read its highlights, lowlights and plan.</p>
      </div>
    </>
  );
}
