// Anthropic spend at a glance: this month against the budget, where it goes, by day and by month.
// Costs are worked out from each AI call's tokens and web searches at Anthropic's list prices (ai_usage),
// then converted to rupees the same way the budget does (rate × forex charges × GST).
import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { ErrorNote, PageHeader, Spinner } from '../components/ui';

interface MonthRow { month: string; activity: string; calls: number; web_searches: number; cost_usd: number }
interface Settings { usd_inr: number; forex_pct?: number; extras_pct?: number; monthly_cap_inr?: number; search_stop_pct?: number }
interface Call { created_at: string; cost_usd: number }

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const usd = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const istNow = () => new Date(Date.now() + 5.5 * 3600e3);
const thisMonth = () => istNow().toISOString().slice(0, 7);
const monthName = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };

export default function AnthropicSpend() {
  const month = thisMonth();
  const rows = useQuery<MonthRow[]>(() => supabase.from('ai_usage_monthly').select('month, activity, calls, web_searches, cost_usd'), []);
  const settings = useQuery<Settings>(() => supabase.from('billing_settings').select('*').eq('id', 1).maybeSingle(), []);
  // This month's calls, for the daily chart (1,000 rows per request).
  const calls = useQuery<Call[]>(async () => {
    const out: Call[] = [];
    const from = new Date(`${month}-01T00:00:00+05:30`).toISOString();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await supabase.from('ai_usage').select('created_at, cost_usd').gte('created_at', from).range(i, i + 999);
      if (error) return { data: null, error };
      out.push(...((data ?? []) as Call[]));
      if (!data || data.length < 1000) return { data: out, error: null };
    }
  }, [month]);
  const [hover, setHover] = useState<number | null>(null);

  const s = settings.data;
  const rate = s ? Number(s.usd_inr) * (1 + Number(s.forex_pct ?? 0) / 100) * (1 + Number(s.extras_pct ?? 0) / 100) : 0;
  const cap = Number(s?.monthly_cap_inr) || 0;
  const stop = cap * (Number(s?.search_stop_pct) || 0) / 100;

  const m = useMemo(() => {
    const all = rows.data ?? [];
    const cur = all.filter(r => r.month === month);
    const monthUsd = cur.reduce((t, r) => t + Number(r.cost_usd), 0);
    const byActivity = [...cur.reduce((map, r) => {
      const x = map.get(r.activity) ?? { activity: r.activity, usd: 0, calls: 0, searches: 0 };
      x.usd += Number(r.cost_usd); x.calls += Number(r.calls); x.searches += Number(r.web_searches);
      return map.set(r.activity, x);
    }, new Map<string, { activity: string; usd: number; calls: number; searches: number }>()).values()].sort((a, b) => b.usd - a.usd);
    const byMonth = [...all.reduce((map, r) => map.set(r.month, (map.get(r.month) ?? 0) + Number(r.cost_usd)), new Map<string, number>())]
      .sort((a, b) => b[0].localeCompare(a[0]));
    return { monthUsd, byActivity, byMonth };
  }, [rows.data, month]);

  const now = istNow(), day = now.getUTCDate(), daysIn = new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getDate();
  const daily = useMemo(() => {
    const d = Array.from({ length: daysIn }, () => 0);
    for (const c of calls.data ?? []) {
      const ist = new Date(Date.parse(c.created_at) + 5.5 * 3600e3);
      if (ist.toISOString().slice(0, 7) === month) d[ist.getUTCDate() - 1] += Number(c.cost_usd);
    }
    return d;
  }, [calls.data, month, daysIn]);

  const spent = m.monthUsd * rate;
  const projected = day ? (spent / day) * daysIn : 0;
  const searchesPaused = stop > 0 && spent >= stop;
  const corePaused = cap > 0 && spent >= cap;
  const maxDay = Math.max(...daily, 0.0001);
  const maxAct = Math.max(...m.byActivity.map(a => a.usd), 0.0001);
  const error = rows.error ?? settings.error;

  const tile = (label: string, value: string, sub: string, tone = '') => (
    <div className="card p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div><div className="mt-1 text-[11px] text-gray-500">{sub}</div></div>);

  return (
    <>
      <PageHeader eyebrow="Anthropic spend" title="AI spend"
        sub="What the Radar's AI (Anthropic Claude) costs: every news check, account lookup, people search, outreach draft and assistant question. Worked out from each call's tokens and web searches at Anthropic's list prices, in rupees including forex charges and GST. Your Anthropic Console invoice is the final figure." />
      {error && <ErrorNote message={/ai_usage|billing_settings|does not exist|schema cache/i.test(error) ? 'Run supabase/migrations/013_ai_usage_billing.sql and 016_monthly_budget.sql in Supabase first.' : error} />}
      {rows.loading || settings.loading ? <Spinner /> : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tile(`Spent in ${monthName(month)}`, inr(spent), `${usd(m.monthUsd)} at Anthropic prices${cap ? ` · ${Math.round((100 * spent) / cap)}% of the ₹${cap.toLocaleString('en-IN')} budget` : ''}`)}
            {tile('Month-end at this pace', inr(projected), `Average ${inr(day ? spent / day : 0)} a day over ${day} day${day === 1 ? '' : 's'}`, cap && projected > cap ? 'text-red-700' : '')}
            {tile('Left before web searches pause', stop ? inr(Math.max(0, stop - spent)) : '–', stop ? `Web searches stop at ${inr(stop)} (${s?.search_stop_pct}% of the budget)` : 'No budget set')}
            {tile('Status', corePaused ? 'All AI paused' : searchesPaused ? 'Web searches paused' : 'Running',
              corePaused ? 'The monthly budget is used up' : searchesPaused ? 'Account research, people, LinkedIn and QA hiring checks wait for next month. News checks and drafts keep running.' : 'Everything runs within the budget',
              corePaused ? 'text-red-700' : searchesPaused ? 'text-amber-600' : 'text-teal-700')}
          </div>

          {cap > 0 && (
            <div className="card p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs"><b>This month against the budget</b>
                <span className="text-gray-500">{inr(spent)} spent · web-search stop {inr(stop)} · budget {inr(cap)}</span></div>
              <div className="relative h-4 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${inr(spent)} of ${inr(cap)} spent`}>
                <div className={`h-full rounded-full ${corePaused ? 'bg-red-600' : searchesPaused ? 'bg-amber-500' : 'bg-brand-500'}`} style={{ width: `${Math.min(100, (100 * spent) / cap)}%` }} />
                {stop > 0 && stop < cap && <div className="absolute inset-y-0 w-0.5 bg-gray-800" style={{ left: `${(100 * stop) / cap}%` }} title={`Web searches stop at ${inr(stop)}`} />}
              </div>
              <p className="mt-2 text-[11px] text-gray-500">The black line is where web searches stop. Admins change the budget and the stop on Admin → Usage & cost.</p>
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="card p-4">
              <h2 className="mb-3 text-sm font-bold">By day, {monthName(month)}</h2>
              {calls.loading ? <Spinner /> : (
                <div className="relative">
                  <div className="flex h-40 items-end gap-[2px] border-b border-line">
                    {daily.map((v, i) => (
                      <div key={i} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} aria-label={`${i + 1} ${monthName(month)}: ${inr(v * rate)}`}>
                        <div className={`w-full rounded-t ${i + 1 > day ? '' : hover === i ? 'bg-brand-700' : 'bg-brand-500'}`} style={{ height: v ? `${Math.max(2, (100 * v) / maxDay)}%` : 0 }} />
                      </div>))}
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-gray-400"><span>1</span><span>{Math.ceil(daysIn / 2)}</span><span>{daysIn}</span></div>
                  <p className="mt-1 h-4 text-[11px] text-gray-600">{hover != null ? <><b>{hover + 1} {monthName(month).split(' ')[0]}</b>: {inr(daily[hover] * rate)} ({usd(daily[hover])})</> : `Highest day: ${inr(maxDay * rate)}. Point at a bar for its amount.`}</p>
                </div>)}
            </div>

            <div className="card p-4">
              <h2 className="mb-3 text-sm font-bold">Where it goes this month</h2>
              {m.byActivity.length === 0 ? <p className="text-xs text-gray-500">No AI use recorded this month yet.</p> : (
                <ul className="space-y-2">
                  {m.byActivity.map(a => (
                    <li key={a.activity} className="text-xs" title={`${a.calls.toLocaleString('en-IN')} calls · ${a.searches.toLocaleString('en-IN')} web searches · ${usd(a.usd)}`}>
                      <div className="flex justify-between gap-2"><span className="truncate font-medium">{a.activity}</span><span className="shrink-0 font-semibold">{inr(a.usd * rate)} <span className="font-normal text-gray-500">· {Math.round((100 * a.usd) / (m.monthUsd || 1))}%</span></span></div>
                      <div className="mt-0.5 h-2 rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(100 * a.usd) / maxAct}%` }} /></div>
                      <div className="mt-0.5 text-[10px] text-gray-500">{a.calls.toLocaleString('en-IN')} calls{a.searches ? ` · ${a.searches.toLocaleString('en-IN')} web searches` : ''}</div>
                    </li>))}
                </ul>)}
            </div>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <thead><tr><th className="th">Month</th><th className="th text-right">At Anthropic prices</th><th className="th text-right">In rupees (forex + GST)</th>{cap > 0 && <th className="th text-right">Of the budget</th>}</tr></thead>
              <tbody>
                {m.byMonth.map(([mo, u]) => (
                  <tr key={mo}><td className="td text-xs font-semibold">{monthName(mo)}{mo === month ? ' (so far)' : ''}</td><td className="td text-right text-xs">{usd(u)}</td><td className="td text-right text-xs font-semibold">{inr(u * rate)}</td>{cap > 0 && <td className="td text-right text-xs">{Math.round((100 * u * rate) / cap)}%</td>}</tr>))}
                {m.byMonth.length > 0 && <tr><td className="td text-xs font-bold">Total</td><td className="td text-right text-xs font-bold">{usd(m.byMonth.reduce((t, [, u]) => t + u, 0))}</td><td className="td text-right text-xs font-bold">{inr(m.byMonth.reduce((t, [, u]) => t + u, 0) * rate)}</td>{cap > 0 && <td className="td" />}</tr>}
              </tbody>
            </table>
            <p className="px-4 pb-3 text-[11px] text-gray-500">Earlier months use today’s rupee rate. Amounts added by hand on Usage & cost (for example from the Anthropic Console) are included.</p>
          </div>
        </div>
      )}
    </>
  );
}
