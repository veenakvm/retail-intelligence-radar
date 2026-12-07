import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Save, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { downloadCsv, formatDate } from '../lib/format';
import { ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';

interface MonthRow { month: string; activity: string; source: string; calls: number; input_tokens: number; output_tokens: number; web_searches: number; cost_usd: number }
interface Settings { usd_inr: number; markup_pct: number; gst_pct: number; bill_from: string; bill_to: string; gstin: string; notes: string; monthly_cap_inr?: number; extras_pct?: number; search_stop_pct?: number; forex_pct?: number; rate_auto?: boolean; rate_source?: string; rate_date?: string | null }
interface Manual { id: string; created_at: string; activity: string; detail: string | null; cost_usd: number }

const DEFAULTS: Settings = { usd_inr: 88, markup_pct: 0, gst_pct: 18, bill_from: '', bill_to: '', gstin: '', notes: '', monthly_cap_inr: 3500, extras_pct: 18, search_stop_pct: 80, forex_pct: 4.13, rate_auto: true };
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number) => Math.round(n).toLocaleString('en-IN');
const monthName = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** AI token usage and its cost, as a bill in rupees for the client. */
export default function UsageCost() {
  const toast = useToast();
  const rows = useQuery<MonthRow[]>(() => supabase.from('ai_usage_monthly').select('*'), []);
  const saved = useQuery<Settings>(() => supabase.from('billing_settings').select('*').eq('id', 1).maybeSingle(), []);
  const manual = useQuery<Manual[]>(() => supabase.from('ai_usage').select('id, created_at, activity, detail, cost_usd').eq('source', 'manual').order('created_at'), []);
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => { if (saved.data) setS({ ...DEFAULTS, ...saved.data }); }, [saved.data]);
  const [period, setPeriod] = useState('all');
  const [add, setAdd] = useState({ date: new Date().toISOString().slice(0, 10), description: 'Earlier AI usage (from Anthropic Console)', usd: '' });
  const [busy, setBusy] = useState(false);
  // Today's market rate for US$ → ₹ (ECB reference rate via frankfurter.app; open.er-api.com as a backup).
  const [market, setMarket] = useState<{ rate: number; date: string; source: string } | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('https://api.frankfurter.app/latest?from=USD&to=INR');
        const j = await r.json();
        if (j?.rates?.INR) return setMarket({ rate: Number(j.rates.INR), date: String(j.date), source: 'ECB reference rate' });
      } catch { /* try the backup */ }
      try {
        const r = await fetch('https://open.er-api.com/v6/latest/USD');
        const j = await r.json();
        if (j?.rates?.INR) return setMarket({ rate: Number(j.rates.INR), date: new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10), source: 'open.er-api.com' });
      } catch { /* keep the saved rate */ }
    })();
  }, []);
  const forexSetUp = saved.data != null && 'forex_pct' in (saved.data as object);
  const auto = forexSetUp ? s.rate_auto !== false : false;
  const usdInr = auto && market ? market.rate : Number(s.usd_inr) || 0;
  // Keep the saved rate current so the collector's budget uses it too.
  useEffect(() => {
    if (!auto || !market || !saved.data || Math.abs(Number(saved.data.usd_inr) - market.rate) < 0.01) return;
    supabase.from('billing_settings').update({ usd_inr: market.rate, rate_source: market.source, rate_date: market.date }).eq('id', 1).then(() => {});
  }, [auto, market, saved.data]);
  const notSetUp = rows.error && /ai_usage|does not exist|schema cache/i.test(rows.error);

  const months = useMemo(() => [...new Set([thisMonth(), ...(rows.data ?? []).map(r => r.month)])].sort().reverse(), [rows.data]);
  const lines = useMemo(() => {
    const by = new Map<string, MonthRow>();
    for (const r of rows.data ?? []) {
      if (period !== 'all' && r.month !== period) continue;
      const key = r.activity;
      const t = by.get(key) ?? { month: '', activity: key, source: r.source, calls: 0, input_tokens: 0, output_tokens: 0, web_searches: 0, cost_usd: 0 };
      t.calls += Number(r.calls); t.input_tokens += Number(r.input_tokens); t.output_tokens += Number(r.output_tokens);
      t.web_searches += Number(r.web_searches); t.cost_usd += Number(r.cost_usd);
      by.set(key, t);
    }
    return [...by.values()].sort((a, b) => b.cost_usd - a.cost_usd);
  }, [rows.data, period]);

  const factor = usdInr * (1 + (Number(s.markup_pct) || 0) / 100);
  const forexPct = forexSetUp ? Number(s.forex_pct) || 0 : 0;
  // Monthly budget: this month's AI cost in rupees including tax and overseas card charges.
  const budgetSetUp = saved.data != null && 'monthly_cap_inr' in (saved.data as object);
  const cap = Number(s.monthly_cap_inr) || 0;
  const realRate = usdInr * (1 + (forexSetUp ? Number(s.forex_pct) || 0 : 0) / 100) * (1 + (Number(s.extras_pct) || 0) / 100);
  const monthUsd = (rows.data ?? []).filter(r => r.month === thisMonth()).reduce((t, r) => t + Number(r.cost_usd), 0);
  const monthInr = monthUsd * realRate;
  const usedPct = cap ? Math.min(100, 100 * monthInr / cap) : 0;
  const searchStop = cap * (Number(s.search_stop_pct) || 0) / 100;
  const consoleUsd = realRate ? Math.floor(cap / realRate) : 0;
  const amount = (usd: number) => usd * factor;
  const totalUsd = lines.reduce((t, l) => t + l.cost_usd, 0);
  const forexAmt = totalUsd * usdInr * forexPct / 100;
  const subtotal = amount(totalUsd) + forexAmt;
  const gst = subtotal * (Number(s.gst_pct) || 0) / 100;
  const total = subtotal + gst;
  const tokensIn = lines.reduce((t, l) => t + l.input_tokens, 0), tokensOut = lines.reduce((t, l) => t + l.output_tokens, 0);
  const searches = lines.reduce((t, l) => t + l.web_searches, 0);
  const periodLabel = period === 'all' ? `All usage to ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : monthName(period);
  const billNo = `AI-${period === 'all' ? new Date().toISOString().slice(0, 10).replace(/-/g, '') : period.replace('-', '')}`;

  const saveSettings = async () => {
    setBusy(true);
    const { monthly_cap_inr, extras_pct, search_stop_pct, forex_pct, rate_auto, rate_source, rate_date, ...rest } = s;
    void rate_source; void rate_date;
    const { error } = await supabase.from('billing_settings').update({ ...rest, usd_inr: usdInr,
      ...(forexSetUp ? { forex_pct: Number(forex_pct) || 0, rate_auto: rate_auto !== false, ...(auto && market ? { rate_source: market.source, rate_date: market.date } : { rate_source: 'Entered by hand', rate_date: null }) } : {}), markup_pct: Number(s.markup_pct) || 0, gst_pct: Number(s.gst_pct) || 0, updated_at: new Date().toISOString(),
      ...(budgetSetUp ? { monthly_cap_inr: Number(monthly_cap_inr) || 0, extras_pct: Number(extras_pct) || 0, search_stop_pct: Math.min(100, Number(search_stop_pct) || 0) } : {}) }).eq('id', 1);
    setBusy(false);
    toast(error ? 'Could not save: ' + error.message : 'Billing settings saved');
  };
  const addManual = async () => {
    const usd = Number(add.usd);
    if (!(usd > 0)) return toast('Enter the amount in US dollars from the Anthropic Console');
    setBusy(true);
    const { error } = await supabase.from('ai_usage').insert({ created_at: new Date(add.date + 'T12:00:00+05:30').toISOString(), activity: add.description.trim() || 'Earlier AI usage', detail: 'Added by hand', cost_usd: usd, source: 'manual', model: '' });
    setBusy(false);
    if (error) return toast('Could not add: ' + error.message);
    setAdd(a => ({ ...a, usd: '' })); rows.reload(); manual.reload(); toast('Added to the bill');
  };
  const removeManual = async (id: string) => {
    const { error } = await supabase.from('ai_usage').delete().eq('id', id);
    if (error) return toast('Could not remove: ' + error.message);
    rows.reload(); manual.reload();
  };
  const exportCsv = () => downloadCsv(`ai-usage-${billNo}.csv`,
    ['Activity', 'Calls', 'Input tokens', 'Output tokens', 'Web searches', 'Cost (USD)', `Amount (INR)`],
    [...lines.map(l => [l.activity, l.calls, l.input_tokens, l.output_tokens, l.web_searches, l.cost_usd.toFixed(4), amount(l.cost_usd).toFixed(2)]),
      ...(forexAmt ? [[`Forex charges ${forexPct}%`, '', '', '', '', '', forexAmt.toFixed(2)]] : []),
      ['Subtotal', '', '', '', '', totalUsd.toFixed(4), subtotal.toFixed(2)], [`GST ${s.gst_pct}%`, '', '', '', '', '', gst.toFixed(2)], ['Total', '', '', '', '', '', total.toFixed(2)]]);

  return (
    <>
      <div className="print:hidden">
        <PageHeader eyebrow="Admin" title="Usage & cost"
          sub="Every AI call the radar makes is recorded with its tokens, web searches and cost. Pick a period, check the rate, and download the bill as a PDF for the client."
          actions={<div className="flex gap-2">
            <button className="btn" onClick={exportCsv} disabled={!lines.length}><FileSpreadsheet className="h-3.5 w-3.5" /> Download CSV</button>
            <button className="btn-primary" onClick={() => window.print()} disabled={!lines.length}><Download className="h-3.5 w-3.5" /> Download PDF</button>
          </div>} />
      </div>
      {notSetUp && <ErrorNote message="Run supabase/migrations/013_ai_usage_billing.sql in Supabase to set this up." />}
      {rows.error && !notSetUp && <ErrorNote message={rows.error} />}

      <div className="card mb-4 p-4 print:hidden">
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <span className="text-sm font-semibold">Monthly AI budget</span>
          <span className="text-xs text-gray-500">This month so far, including tax and overseas card charges</span>
        </div>
        {!budgetSetUp ? <p className="text-xs text-amber-700">Run supabase/migrations/016_monthly_budget.sql in Supabase to turn on the monthly cap.</p> : <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <div><div className="text-2xl font-bold">{inr(monthInr)}</div><div className="text-[11px] text-gray-500">of {inr(cap)} · {Math.round(usedPct)}% used</div></div>
            <div className="min-w-[240px] flex-1">
              <div className="relative h-3 overflow-hidden rounded-full bg-gray-100">
                <div className={`h-full ${monthInr >= cap ? 'bg-red-500' : monthInr >= searchStop ? 'bg-amber-500' : 'bg-teal-500'}`} style={{ width: `${usedPct}%` }} />
                {cap > 0 && <div className="absolute top-0 h-full w-0.5 bg-gray-500" style={{ left: `${Math.min(100, 100 * searchStop / cap)}%` }} title="Web searches stop here" />}
              </div>
              <div className="mt-1 text-[11px] text-gray-500">
                {monthInr >= cap ? 'Cap reached: all AI work is paused until next month.' : monthInr >= searchStop ? `Web searches paused (over ${s.search_stop_pct}%). News scanning continues until the cap.` : `Web searches (people, LinkedIn, account lookups) stop at ${inr(searchStop)}; everything stops at ${inr(cap)}.`}
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs sm:max-w-xl">
            <label>Monthly cap ₹<input type="number" step="100" className="field mt-1" value={s.monthly_cap_inr ?? ''} onChange={e => setS({ ...s, monthly_cap_inr: e.target.value as unknown as number })} /></label>
            <label>GST on the AI invoice %<input type="number" step="1" className="field mt-1" value={s.extras_pct ?? ''} onChange={e => setS({ ...s, extras_pct: e.target.value as unknown as number })} /></label>
            <label>Stop web searches at %<input type="number" step="5" className="field mt-1" value={s.search_stop_pct ?? ''} onChange={e => setS({ ...s, search_stop_pct: e.target.value as unknown as number })} /></label>
          </div>
          <p className="mt-2 text-[11px] text-gray-500">
            1 US$ costs you about ₹{realRate.toFixed(2)} (rate ₹{usdInr.toFixed(2)}{forexPct ? ` + forex ${forexPct}%` : ''} + GST {Number(s.extras_pct) || 0}%), so {inr(cap)} buys about <b>US$ {consoleUsd}</b> of AI a month.
            As a hard stop, set the same US$ {consoleUsd} as the monthly spend limit in console.anthropic.com and turn auto-reload off. Save settings below to apply changes.
          </p>
        </>}
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_1fr] print:hidden">
        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">Billing settings</div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label>1 US$ in ₹<input type="number" step="0.01" className="field mt-1 disabled:bg-gray-50" disabled={auto && !!market} value={auto && market ? market.rate : s.usd_inr} onChange={e => setS({ ...s, usd_inr: e.target.value as unknown as number })} /></label>
            <label>Margin %<input type="number" step="1" className="field mt-1" value={s.markup_pct} onChange={e => setS({ ...s, markup_pct: e.target.value as unknown as number })} /></label>
            <label>GST %<input type="number" step="1" className="field mt-1" value={s.gst_pct} onChange={e => setS({ ...s, gst_pct: e.target.value as unknown as number })} /></label>
          </div>
          {forexSetUp ? (
            <div className="mt-2 grid grid-cols-3 items-end gap-2 text-xs">
              <label className="col-span-2 flex items-start gap-1.5 pb-1">
                <input type="checkbox" className="mt-0.5 accent-brand-500" checked={auto} onChange={e => setS({ ...s, rate_auto: e.target.checked })} />
                <span>Use today’s market rate{market ? <> · <b>₹{market.rate.toFixed(2)}</b> <span className="text-gray-500">({market.source}, {formatDate(market.date)})</span></> : <span className="text-gray-500"> · could not load it, the saved rate is used</span>}</span>
              </label>
              <label>Forex charges %<input type="number" step="0.01" className="field mt-1" value={s.forex_pct ?? ''} onChange={e => setS({ ...s, forex_pct: e.target.value as unknown as number })} title="Bank markup on overseas card payments plus GST on it" /></label>
            </div>
          ) : <p className="mt-2 text-[11px] text-amber-700">Run supabase/migrations/017_forex.sql in Supabase to add forex charges and the live market rate.</p>}
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <label>Bill from<textarea className="field mt-1 min-h-[64px]" value={s.bill_from} onChange={e => setS({ ...s, bill_from: e.target.value })} placeholder="Your name / company, address" /></label>
            <label>Bill to<textarea className="field mt-1 min-h-[64px]" value={s.bill_to} onChange={e => setS({ ...s, bill_to: e.target.value })} placeholder="AlgoShack Technologies, address" /></label>
            <label>Your GSTIN<input className="field mt-1" value={s.gstin} onChange={e => setS({ ...s, gstin: e.target.value })} placeholder="Leave blank if not registered" /></label>
            <label>Note on the bill<input className="field mt-1" value={s.notes} onChange={e => setS({ ...s, notes: e.target.value })} placeholder="e.g. Payment within 15 days" /></label>
          </div>
          <div className="mt-2 flex items-center gap-3"><button className="btn" disabled={busy || !!notSetUp} onClick={saveSettings}><Save className="h-3.5 w-3.5" /> Save settings</button>
            <span className="text-[11px] text-gray-500">Rupees = US$ cost × rate × (1 + margin), plus forex charges, then GST. Forex default 4.13% = bank markup 3.5% + 18% GST on it.</span></div>
        </div>
        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">Add earlier usage</div>
          <p className="mb-2 text-[11px] text-gray-500">Usage before tracking started is not in the app. Take the US$ amount from console.anthropic.com → Cost (for the radar's API key) and add it here, one line per month.</p>
          <div className="grid grid-cols-[130px_1fr_100px_auto] gap-2 text-xs">
            <input type="date" className="field" value={add.date} onChange={e => setAdd({ ...add, date: e.target.value })} aria-label="Date" />
            <input className="field" value={add.description} onChange={e => setAdd({ ...add, description: e.target.value })} aria-label="Description" />
            <input type="number" step="0.01" className="field" value={add.usd} onChange={e => setAdd({ ...add, usd: e.target.value })} placeholder="US$" aria-label="Amount in US dollars" />
            <button className="btn" disabled={busy || !!notSetUp} onClick={addManual}><Plus className="h-3.5 w-3.5" /> Add</button>
          </div>
          {(manual.data ?? []).length > 0 && <ul className="mt-2 divide-y divide-line text-xs">
            {(manual.data ?? []).map(m => <li key={m.id} className="flex items-center gap-2 py-1.5">
              <span className="w-24 text-gray-500">{m.created_at.slice(0, 10)}</span><span className="flex-1">{m.activity}</span><span>US$ {Number(m.cost_usd).toFixed(2)}</span>
              <button className="p-1 text-gray-400 hover:text-red-600" aria-label="Remove" onClick={() => removeManual(m.id)}><Trash2 className="h-3.5 w-3.5" /></button>
            </li>)}
          </ul>}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <span className="text-xs text-gray-500">Period</span>
        <select className="field w-auto py-1.5 text-sm" value={period} onChange={e => setPeriod(e.target.value)} aria-label="Period">
          <option value="all">All to date</option>
          {months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
      </div>

      {rows.loading || saved.loading ? <Spinner /> : (
        <div className="card p-6 print:border-0 print:p-0 print:shadow-none">
          <div className="flex flex-wrap justify-between gap-4 border-b border-line pb-4">
            <div>
              <div className="text-xl font-bold">Bill: AI usage</div>
              <div className="text-xs text-gray-500">Retail Intelligence Radar · {periodLabel}</div>
            </div>
            <div className="text-right text-xs">
              <div>Bill no. <b>{billNo}</b></div>
              <div>Date {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
              {s.gstin && <div>GSTIN {s.gstin}</div>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-b border-line py-4 text-xs">
            <div><div className="mb-1 font-semibold text-gray-500">From</div><div className="whitespace-pre-wrap">{s.bill_from || '—'}</div></div>
            <div><div className="mb-1 font-semibold text-gray-500">To</div><div className="whitespace-pre-wrap">{s.bill_to || '—'}</div></div>
          </div>
          {lines.length === 0 ? <p className="py-6 text-sm text-gray-500">No usage recorded for this period yet.</p> : (
            <table className="mt-3 w-full text-xs">
              <thead><tr className="text-left text-gray-500">
                <th className="py-2">Activity</th><th className="py-2 text-right">AI calls</th><th className="py-2 text-right">Tokens in</th><th className="py-2 text-right">Tokens out</th><th className="py-2 text-right">Web searches</th><th className="py-2 text-right">Amount</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {lines.map(l => <tr key={l.activity}>
                  <td className="py-2">{l.activity}</td>
                  <td className="py-2 text-right">{l.source === 'manual' ? '—' : num(l.calls)}</td>
                  <td className="py-2 text-right">{l.source === 'manual' ? '—' : num(l.input_tokens)}</td>
                  <td className="py-2 text-right">{l.source === 'manual' ? '—' : num(l.output_tokens)}</td>
                  <td className="py-2 text-right">{l.source === 'manual' ? '—' : num(l.web_searches)}</td>
                  <td className="py-2 text-right font-medium">{inr(amount(l.cost_usd))}</td>
                </tr>)}
              </tbody>
              <tfoot className="text-sm">
                {forexAmt > 0 && <tr className="border-t border-line text-xs"><td className="py-2" colSpan={5}>Forex and overseas card charges ({forexPct}% of the AI cost paid in US$)</td><td className="py-2 text-right font-medium">{inr(forexAmt)}</td></tr>}
                <tr className="border-t-2 border-line"><td className="pt-3" colSpan={2}>Total tokens: {num(tokensIn + tokensOut)} · web searches: {num(searches)}</td><td colSpan={3} className="pt-3 text-right">Subtotal</td><td className="pt-3 text-right">{inr(subtotal)}</td></tr>
                {Number(s.gst_pct) > 0 && <tr><td colSpan={5} className="pt-1 text-right">GST {s.gst_pct}%</td><td className="pt-1 text-right">{inr(gst)}</td></tr>}
                <tr><td colSpan={5} className="pt-2 text-right text-base font-bold">Total payable</td><td className="pt-2 text-right text-base font-bold">{inr(total)}</td></tr>
              </tfoot>
            </table>
          )}
          <p className="mt-4 text-[11px] text-gray-500">
            {Number(s.markup_pct)
              ? 'Amounts cover the AI processing (tokens and web searches) used by the radar in this period, including handling.'
              : `Amounts are calculated from the tokens and web searches of each AI call at Anthropic's published API prices, converted at ₹${usdInr.toFixed(2)} per US$${auto && market ? ` (${market.source}, ${formatDate(market.date)})` : ''}${forexPct ? `, plus ${forexPct}% forex charges on the payment in US$` : ''}.`}
            {s.notes ? ` ${s.notes}` : ''}
          </p>
          <p className="mt-1 text-[11px] text-gray-400 print:hidden">For checking: the AI cost in US$ for this period is {totalUsd.toFixed(2)}. Compare it with console.anthropic.com → Cost.</p>
        </div>
      )}
    </>
  );
}
