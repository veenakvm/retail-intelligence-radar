import { useEffect, useState } from 'react';
import { Check, Download, ExternalLink, ListChecks, Plus, Search, Send, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery, useTeam, createOpportunityFromSignal } from '../lib/data';
import { downloadCsv, formatDate } from '../lib/format';
import { SECTORS, SIGNAL_TYPES, SOURCE_LABELS, type Signal } from '../lib/types';
import { ServiceLineChip } from '../components/serviceLine';
import { OutreachDialog } from '../components/outreach';
import { SERVICE_LINE_NAMES } from '../lib/serviceLines';
import { Empty, ErrorNote, FitScore, PageHeader, ScoreExplanation, SignalBadge, Spinner, Tag, useToast } from '../components/ui';

const PAGE_SIZES = [50, 100, 200, 500];

export default function Feed({ initialServiceLine, onFilterApplied }: { initialServiceLine?: string; onFilterApplied?: () => void } = {}) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [sector, setSector] = useState('');
  const [kind, setKind] = useState('');
  const [days, setDays] = useState('30');
  const [minFit, setMinFit] = useState('0');
  const [line, setLine] = useState(initialServiceLine ?? '');
  useEffect(() => { if (initialServiceLine) { setLine(initialServiceLine); setPage(0); onFilterApplied?.(); } }, [initialServiceLine, onFilterApplied]);
  const [showAll, setShowAll] = useState(false);
  const [qaOnly, setQaOnly] = useState(true);
  const [page, setPage] = useState(0);
  const [PAGE, setPageSize] = useState(() => { try { const v = Number(localStorage.getItem('feedPageSize')); return PAGE_SIZES.includes(v) ? v : 50; } catch { return 50; } });
  const [outreachFor, setOutreachFor] = useState<Signal | null>(null);
  const team = useTeam();

  // Articles each person ticks are remembered for them in this browser.
  const [uid, setUid] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [onlySelected, setOnlySelected] = useState(false);
  useEffect(() => { supabase.auth.getUser().then(({ data: u }) => setUid(u.user?.id ?? null)); }, []);
  useEffect(() => {
    if (!uid) return;
    try { const v = JSON.parse(localStorage.getItem(`feedSelected:${uid}`) || '[]'); if (Array.isArray(v)) setSelected(new Set(v as string[])); } catch { /* ignore */ }
  }, [uid]);
  const saveSelected = (next: Set<string>) => {
    setSelected(next);
    if (!next.size) setOnlySelected(false);
    try { if (uid) localStorage.setItem(`feedSelected:${uid}`, JSON.stringify([...next])); } catch { /* private mode */ }
  };
  const toggle = (id: string) => { const n = new Set(selected); if (n.has(id)) n.delete(id); else n.add(id); saveSelected(n); };

  // Accounts already in the pipeline: their "Pipeline" button is greyed out for everyone.
  const opps = useQuery<{ id: string; company: string; signal_id: string | null; owner_id: string | null }[]>(() =>
    supabase.from('opportunities').select('id, company, signal_id, owner_id').neq('stage', 'Closed'), []);
  const inPipeline = (s: Signal) => (opps.data ?? []).find(o => o.signal_id === s.id || (!!s.company && o.company.toLowerCase() === s.company.toLowerCase()));
  const ownerName = (id: string | null) => { const m = team.data?.find(t => t.user_id === id); return m ? m.full_name || m.email.split('@')[0] : 'unassigned'; };

  const { data, error, loading } = useQuery<Signal[]>(() => {
    if (onlySelected && selected.size) return supabase.from('signals').select('*').in('id', [...selected]).order('published_at', { ascending: false, nullsFirst: false });
    let query = supabase.from('signals').select('*');
    query = applyFilters(query);
    return query.order('published_at', { ascending: false, nullsFirst: false }).range(page * PAGE, page * PAGE + PAGE);
  }, [search, country, sector, kind, line, days, minFit, showAll, qaOnly, page, PAGE, onlySelected, onlySelected ? selected.size : 0]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters<Q extends { eq: any; in: any; gte: any; textSearch: any }>(query: Q): Q {
    if (!showAll) query = query.eq('relevant', true);
    if (qaOnly && !showAll) query = (query as unknown as { not: (c: string, o: string, v: null) => Q }).not('qa_angle', 'is', null);
    if (country) query = query.eq('country', country);
    if (sector) query = query.eq('sector', sector);
    if (kind === 'money') query = query.in('signal_type', ['Investment', 'Acquisition']);
    else if (kind) query = query.eq('signal_type', kind);
    if (line) query = query.eq('fit_area', line);
    if (Number(minFit) > 0) query = query.gte('fit_score', Number(minFit));
    if (days !== 'all') query = query.gte('published_at', new Date(Date.now() - Number(days) * 86400000).toISOString());
    if (search) query = query.textSearch('search', search, { type: 'websearch', config: 'english' });
    return query;
  }

  // Totals for the current filters: articles and distinct companies.
  const totals = useQuery<{ articles: number; companies: number }>(async () => {
    const { count, error: e } = await applyFilters(supabase.from('signals').select('id', { count: 'exact', head: true }));
    if (e) return { data: null, error: e };
    const names = new Set<string>();
    for (let from = 0; from < Math.min(count ?? 0, 50000); from += 1000) {
      const { data: part, error: e2 } = await applyFilters(supabase.from('signals').select('company')).not('company', 'is', null).range(from, from + 999);
      if (e2) return { data: null, error: e2 };
      (part ?? []).forEach((x: { company: string | null }) => { const n = (x.company ?? '').trim().toLowerCase(); if (n) names.add(n); });
      if ((part ?? []).length < 1000) break;
    }
    return { data: { articles: count ?? 0, companies: names.size }, error: null };
  }, [search, country, sector, kind, line, days, minFit, showAll, qaOnly]);

  const rows = onlySelected ? (data ?? []) : (data ?? []).slice(0, PAGE);
  const hasMore = (data ?? []).length > PAGE;
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  const addToPipeline = async (s: Signal) => {
    const r = await createOpportunityFromSignal(s);
    toast(r.error ? 'Could not add: ' + r.error : r.created ? `Added ${s.company || 'signal'} to pipeline` : `${s.company} is already in the pipeline`);
    opps.reload();
  };
  const addSelected = async () => {
    const { data: picked } = await supabase.from('signals').select('*').in('id', [...selected]);
    let added = 0, already = 0;
    for (const s of (picked ?? []) as Signal[]) {
      if (!s.relevant || inPipeline(s)) { already++; continue; }
      const r = await createOpportunityFromSignal(s);
      if (r.created) added++; else already++;
    }
    opps.reload();
    toast(`${added} added to the pipeline${already ? `, ${already} already there or not relevant` : ''}`);
  };

  const exportSelected = async () => {
    const { data: picked } = await supabase.from('signals').select('*').in('id', [...selected]);
    exportRows((picked ?? []) as Signal[], 'selected-signals');
  };
  const exportCsv = () => exportRows(rows, 'retail-signals');
  const exportRows = (list: Signal[], name: string) => downloadCsv(`${name}-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Published', 'Company', 'Market', 'Sector', 'Signal', 'Headline', 'Summary', 'Why it matters for QA (AI)', 'Implication (AI)', 'Fit area (AI)', 'Fit score', 'Why this score (AI)', 'To improve the score (AI)', 'Investor', 'Amount', 'Currency', 'Publisher', 'Source', 'URL'],
    list.map(s => [s.published_at?.slice(0, 10), s.company, s.country, s.sector, s.signal_type, s.title, s.summary, s.qa_angle ?? '', s.business_implication, s.fit_area, s.fit_score, s.score_reason, s.score_improvement, s.investor, s.amount, s.currency, s.publisher, SOURCE_LABELS[s.source_type], s.url]));

  return (
    <>
      <PageHeader eyebrow="Intelligence Radar" title="QA / QE signals"
        sub="Retail and digital-commerce news that creates a quality-engineering or testing need: new apps and platforms, replatforming, POS and omnichannel rollouts, tech leadership changes, QA hiring. Business news with no QA angle is hidden unless you untick the box."
        actions={<button className="btn" onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> Export CSV</button>} />

      <div className="card mb-3 p-3">
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setSearch(q.trim()); setPage(0); }}>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input className="field pl-8" value={q} onChange={e => setQ(e.target.value)} placeholder="Search company, headline, investor… then press Enter" />
          </div>
          <select className="field w-auto" value={country} onChange={e => reset(setCountry)(e.target.value)} aria-label="Market">
            <option value="">All markets</option><option>India</option><option>USA</option>
          </select>
          <select className="field w-auto" value={sector} onChange={e => reset(setSector)(e.target.value)} aria-label="Sector">
            <option value="">All sectors</option>{SECTORS.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="field w-auto" value={kind} onChange={e => reset(setKind)(e.target.value)} aria-label="Signal type">
            <option value="">All signals</option><option value="money">Funding &amp; acquisitions</option>{SIGNAL_TYPES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="field w-auto" value={line} onChange={e => reset(setLine)(e.target.value)} aria-label="Service line">
            <option value="">All service lines</option>{SERVICE_LINE_NAMES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="field w-auto" value={days} onChange={e => reset(setDays)(e.target.value)} aria-label="Period">
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option>
          </select>
          <select className="field w-auto" value={minFit} onChange={e => reset(setMinFit)(e.target.value)} aria-label="Minimum fit">
            <option value="0">Any fit score</option><option value="60">Fit 60+</option><option value="80">Fit 80+</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
            <input type="checkbox" className="accent-brand-500" checked={qaOnly} onChange={e => reset(setQaOnly)(e.target.checked)} />
            Only news with a QA angle
          </label>
          <label className="flex items-center gap-1.5 text-xs text-gray-600">
            <input type="checkbox" className="accent-brand-500" checked={showAll} onChange={e => reset(setShowAll)(e.target.checked)} />
            Include filtered-out articles
          </label>
        </form>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card px-4 py-3"><div className="text-[11px] uppercase tracking-wide text-gray-500">Companies</div><div className="text-2xl font-bold">{totals.data ? totals.data.companies.toLocaleString('en-IN') : '…'}</div><div className="text-[11px] text-gray-500">with the filters above</div></div>
        <div className="card px-4 py-3"><div className="text-[11px] uppercase tracking-wide text-gray-500">Articles</div><div className="text-2xl font-bold">{totals.data ? totals.data.articles.toLocaleString('en-IN') : '…'}</div><div className="text-[11px] text-gray-500">{showAll ? 'including filtered-out' : 'relevant signals'}</div></div>
        <div className="card px-4 py-3"><div className="text-[11px] uppercase tracking-wide text-gray-500">In pipeline</div><div className="text-2xl font-bold">{(opps.data ?? []).length}</div><div className="text-[11px] text-gray-500">open accounts</div></div>
        <div className="card px-4 py-3"><div className="text-[11px] uppercase tracking-wide text-gray-500">Sectors covered</div><div className="text-2xl font-bold">{SECTORS.length - 1}</div><div className="text-[11px] text-gray-500">India and USA</div></div>
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/60 p-2.5 text-xs">
          <ListChecks className="h-4 w-4 text-brand-600" /><b>{selected.size} selected</b>
          <button className={onlySelected ? 'btn-primary' : 'btn'} onClick={() => { setOnlySelected(v => !v); setPage(0); }}>{onlySelected ? 'Showing selected only' : 'Show only selected'}</button>
          <button className="btn" onClick={addSelected}><Plus className="h-3.5 w-3.5" /> Add selected to pipeline</button>
          <button className="btn" onClick={exportSelected}><Download className="h-3.5 w-3.5" /> Export selected</button>
          <button className="btn ml-auto" onClick={() => saveSelected(new Set())}><X className="h-3.5 w-3.5" /> Clear selection</button>
        </div>
      )}
      {error && <ErrorNote message={error} />}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className="th w-8">
                <input type="checkbox" className="accent-brand-500" aria-label="Select all on this page"
                  checked={rows.length > 0 && rows.every(s => selected.has(s.id))}
                  onChange={e => { const n = new Set(selected); rows.forEach(s => (e.target.checked ? n.add(s.id) : n.delete(s.id))); saveSelected(n); }} />
              </th>
              <th className="th">Company / development</th>
              <th className="th">Market / sector</th>
              <th className="th">Signal</th>
              <th className="th">Why it matters for QA <span className="normal-case font-normal">(AI)</span></th>
              <th className="th">Fit score, service line, reason &amp; how to improve <span className="normal-case font-normal">(AI)</span></th>
              <th className="th"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7}><Spinner /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7}><Empty>{onlySelected ? 'None of your selected articles are left.' : qaOnly && !showAll ? 'No news with a QA angle for these filters yet. News is being re-checked for QA relevance; untick “Only news with a QA angle” to see everything collected.' : 'No matching signals.'}</Empty></td></tr>
            ) : rows.map(s => (
              <tr key={s.id} className={`${s.relevant === false ? 'opacity-60' : ''} ${selected.has(s.id) ? 'bg-brand-50/40' : ''}`}>
                <td className="td"><input type="checkbox" className="accent-brand-500" checked={selected.has(s.id)} onChange={() => toggle(s.id)} aria-label={`Select ${s.company || s.title}`} /></td>
                <td className="td max-w-[340px]">
                  {s.company && <div className="font-bold">{s.company}</div>}
                  <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-brand-600">
                    {s.title} <ExternalLink className="inline h-3 w-3 text-gray-400" />
                  </a>
                  <div className="mt-1 text-[11px] text-[#6c788a]">{s.publisher || SOURCE_LABELS[s.source_type]} · {formatDate(s.published_at)}</div>
                  {s.summary && <div className="mt-1 text-[11px] text-gray-600">{s.summary}</div>}
                </td>
                <td className="td whitespace-nowrap">{s.country ?? '—'}<br /><span className="text-[#6c788a]">{s.sector ?? ''}</span></td>
                <td className="td">
                  <SignalBadge type={s.relevant === false ? 'Not relevant' : s.signal_type} />
                  {s.investor && <div className="mt-1 text-[11px]">{s.signal_type === 'Acquisition' ? 'Acquirer' : 'Investor'}: {s.investor}</div>}
                </td>
                <td className="td max-w-[280px]">{s.qa_angle ? <span className="font-medium text-gray-800">{s.qa_angle}</span> : <span className="text-gray-400">{s.business_implication ? `No QA angle. ${s.business_implication}` : '—'}</span>}</td>
                <td className="td min-w-[260px] max-w-[340px]">
                  <div className="flex flex-wrap items-center gap-1.5"><FitScore score={s.fit_score} /><ServiceLineChip label={s.fit_area} /></div>
                  <ScoreExplanation reason={s.score_reason} improvement={s.score_improvement} />
                  <div className="mt-1.5"><Tag>{SOURCE_LABELS[s.source_type]}</Tag></div>
                </td>
                <td className="td">
                  {s.relevant && (
                    <div className="flex flex-col gap-1.5">
                      {(() => { const o = inPipeline(s); return o
                        ? <button className="btn cursor-not-allowed whitespace-nowrap bg-gray-100 text-gray-400" disabled title={`Already in the pipeline (owner: ${ownerName(o.owner_id)})`}><Check className="h-3.5 w-3.5" /> In pipeline</button>
                        : <button className="btn whitespace-nowrap" onClick={() => addToPipeline(s)}><Plus className="h-3.5 w-3.5" /> Pipeline</button>; })()}
                      <button className="btn whitespace-nowrap" onClick={() => setOutreachFor(s)}><Send className="h-3.5 w-3.5" /> Outreach</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
        <span>{onlySelected ? `${rows.length} selected articles` : `Page ${page + 1}${totals.data ? ` of ${Math.max(1, Math.ceil(totals.data.articles / PAGE))} · showing ${page * PAGE + 1}–${page * PAGE + rows.length} of ${totals.data.articles.toLocaleString('en-IN')}` : ''}`}</span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5">Per page
            <select className="field w-auto py-1 text-xs" value={PAGE} aria-label="Articles per page"
              onChange={e => { const v = Number(e.target.value); setPageSize(v); setPage(0); try { localStorage.setItem('feedPageSize', String(v)); } catch { /* ignore */ } }}>
              {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="btn" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
          <button className="btn" disabled={!hasMore || onlySelected} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      </div>
      {outreachFor && (
        <OutreachDialog title={outreachFor.company || outreachFor.title} signalId={outreachFor.id} onClose={() => setOutreachFor(null)} />
      )}
      <p className="mt-3 text-[11px] text-[#6c788a]">
        Summaries, implications and fit scores are AI-generated from headlines and snippets. Open the source and verify before outreach.
      </p>
    </>
  );
}
