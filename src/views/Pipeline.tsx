import { useEffect, useMemo, useState } from 'react';
import { Building2, Columns3, Mail, Download, ExternalLink, List, Phone, Plus, RefreshCw, Send, Sparkles, Upload, UserPlus, UserRound, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery, useTeam } from '../lib/data';
import { downloadCsv, formatDate, timeAgo } from '../lib/format';
import { PRIORITIES, STAGES, type Contact, type Opportunity, type OpportunityActivity, type TeamMember } from '../lib/types';
import { Empty, ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';
import { Dialog, SidePanel } from '../components/overlay';
import { ContactCard, ContactForm, emptyContact } from '../components/contacts';
import { BuyingCommittee, RoleBadge } from '../components/buyingRole';
import { OutreachDialog } from '../components/outreach';
import { BriefTab, CallNotesTab, CloseDialog, ProposalTab } from '../components/workflows';
import { FindRightPerson, PeopleInNews } from '../components/peopleFinder';
import { PipelineAgencyExportDialog } from '../components/agencyExport';
import { whoTheyAre } from '../lib/icp';
import { RETAIL_DIVISIONS } from '../lib/divisions';
import { PRIORITIES as PRIORITY_LEVELS } from '../lib/icpPlaybook';
import { usePlaybook } from '../lib/playbookStore';
import { Category, QaHiring, QaIntelSection, Stars, TierBadge, icpOf, tierRank } from '../components/qaIntel';
import { UploadAccountsDialog } from '../components/uploadAccounts';
import { AddToCampaignDialog } from '../components/campaignAdd';
import { FocusSourceCards, countBy, hiringCounts } from '../components/focusCards';
import { DATES, SOURCES, followUpDue, fmtDay, sourceOf, sourceStyle, type DateKey } from '../lib/focus';

const STAGE_ACCENT: Record<string, string> = {
  Research: 'bg-gray-400',
  'To validate': 'bg-amber-400',
  Engaged: 'bg-brand-500',
  Qualified: 'bg-teal-500',
  Closed: 'bg-gray-300',
};

type ContactLite = { full_name: string; role: string; linkedin_url: string; do_not_contact?: boolean; agency_sent_at?: string | null };
type OppWithCount = Opportunity & { contacts?: ContactLite[] };

const FLAG_MIGRATION = 'Run supabase/migrations/019_focus_dates.sql in Supabase first.';
const isMigrationError = (m: string) => /_date|source|must_/.test(m) && /column|schema cache/.test(m);
function SourceBadge({ o }: { o: Opportunity }) {
  const v = sourceOf(o);
  return <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sourceStyle(v)}`} title={SOURCES.find(x => x.value === v)?.meaning}>{v}</span>;
}
/** What each priority and source means (shown above the pipeline). */
function FocusLegend() {
  const pb = usePlaybook();
  return (
    <details className="card mb-3 p-3 text-xs">
      <summary className="cursor-pointer font-semibold text-gray-700">What do Top priority, Must watch and Source mean?</summary>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div><p className="mb-1 font-semibold">Priority (from the account score out of 100)</p>
          <ul className="space-y-1">{PRIORITY_LEVELS.map(f => <li key={f.name} className="flex items-start gap-2"><span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${f.badge}`}>{f.icon} {f.name}</span><span className="text-gray-600">{f.meaning(pb.thresholds)}</span></li>)}</ul>
          <p className="mt-1 text-gray-500">The score and its criteria are on the <b>Scoring</b> tab, where the team can change them. Open an account to see the evidence for each point.</p></div>
        <div><p className="mb-1 font-semibold">Source (where the account came from)</p>
          <ul className="space-y-1">{SOURCES.map(x => <li key={x.value} className="flex items-start gap-2"><span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${x.badge}`}>{x.value}</span><span className="text-gray-600">{x.meaning}</span></li>)}</ul>
          <p className="mb-1 mt-2 font-semibold">Dates the team enters</p>
          <ul className="space-y-0.5 text-gray-600">{DATES.map(d => <li key={d.key}><b>{d.label}:</b> {d.hint}.</li>)}<li>A follow-up date that is today or past shows in red.</li></ul></div>
      </div>
    </details>
  );
}
function DateInput({ value, onChange, due }: { value?: string | null; onChange: (v: string | null) => void; due?: boolean }) {
  return <input type="date" className={`field w-[130px] py-1 text-xs ${due ? 'border-red-400 bg-red-50 text-red-700' : ''}`} value={value ?? ''} onChange={e => onChange(e.target.value || null)} />;
}

export default function Pipeline({ openNew, onNewHandled }: { openNew?: boolean; onNewHandled?: () => void }) {
  const toast = useToast();
  const team = useTeam();
  const pb = usePlaybook();
  const [layout, setLayout] = useState<'board' | 'table'>(() => (localStorage.getItem('pipelineLayout') as 'board' | 'table') || 'board');
  const [q, setQ] = useState('');
  const [me, setMe] = useState<string | null>(null);
  // Filters, remembered for each person in this browser.
  type Filters = { priority: string; owner: string; stage: string; division: string; source: string; focus: string; tier: string; vertical: string };
  const noFilters: Filters = { priority: '', owner: '', stage: '', division: '', source: '', focus: '', tier: '', vertical: '' };
  const [filters, setFilters] = useState<Filters>(noFilters);
  useEffect(() => {
    if (!me) return;
    try { const v = JSON.parse(localStorage.getItem(`pipelineFilters:${me}`) || 'null'); if (v && typeof v === 'object') setFilters({ ...noFilters, ...v, priority: '', division: '' }); } catch { /* ignore */ }
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const setFilter = (k: keyof Filters, v: string) => {
    const next = { ...filters, [k]: v };
    setFilters(next);
    try { if (me) localStorage.setItem(`pipelineFilters:${me}`, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const filtered = !!(filters.tier || filters.vertical || filters.owner || filters.stage || filters.source || filters.focus || q);
  const [moreCols, setMoreCols] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [agency, setAgency] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [campaign, setCampaign] = useState(false);
  // Accounts each person ticks are remembered for them in this browser.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!me) return;
    try { const v = JSON.parse(localStorage.getItem(`pipelineSelected:${me}`) || '[]'); if (Array.isArray(v)) setPicked(new Set(v as string[])); } catch { /* ignore */ }
  }, [me]);
  const savePicked = (next: Set<string>) => { setPicked(next); try { if (me) localStorage.setItem(`pipelineSelected:${me}`, JSON.stringify([...next])); } catch { /* private mode */ } };
  const togglePick = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); savePicked(n); };

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);
  useEffect(() => { try { localStorage.setItem('pipelineLayout', layout); } catch { /* private mode */ } }, [layout]);
  useEffect(() => { if (openNew) { setAdding(true); onNewHandled?.(); } }, [openNew, onNewHandled]);

  const { data, error, loading, reload } = useQuery<OppWithCount[]>(async () => {
    const sel = (extra: string) => `*, signal:signals(url, title, fit_score), contacts:contacts!contacts_opportunity_id_fkey(full_name, role, linkedin_url, do_not_contact${extra}), poc:contacts!opportunities_primary_contact_id_fkey(full_name, role, phone, email)`;
    const full = await supabase.from('opportunities').select(sel(', agency_sent_at')).order('updated_at', { ascending: false });
    if (!full.error) return full;
    // Before migration 008 there is no agency_sent_at column.
    const noSent = await supabase.from('opportunities').select(sel('')).order('updated_at', { ascending: false });
    if (!noSent.error) return noSent;
    // Before migration 003 there is no point-of-contact column.
    return supabase.from('opportunities').select('*, signal:signals(url, title, fit_score), contacts(full_name, role, linkedin_url)').order('updated_at', { ascending: false });
  }, []);

  const rows = useMemo(() => (data ?? []).filter(o =>
    (!filters.tier || (filters.tier === ':none' ? !icpOf(o).tier : filters.tier === ':hiring' ? (o.icp_breakdown?.qa_hiring_now?.met ?? o.hiring_qa === 'Yes') : icpOf(o).tier?.name === filters.tier)) &&
    (!filters.vertical || (filters.vertical.includes('|') ? `${o.vertical}|${o.subcategory}` === filters.vertical : o.vertical === filters.vertical)) &&
    (!filters.owner || (filters.owner === 'me' ? o.owner_id === me : filters.owner === 'none' ? !o.owner_id : o.owner_id === filters.owner)) &&
    (!filters.stage || (filters.stage === 'open' ? o.stage !== 'Closed' : o.stage === filters.stage)) &&
    (!filters.source || sourceOf(o) === filters.source) &&
    (!filters.focus || (filters.focus === ':due' ? followUpDue(o) : true)) &&
    (!q || [o.company, o.trigger, o.fit, o.next_action, o.notes].join(' ').toLowerCase().includes(q.toLowerCase())))
    // Top priority first, then Must watch, Nurture, not scored; then the higher score, then the sales rating.
    .sort((a, b) => tierRank(a) - tierRank(b) || (icpOf(b).score ?? -1) - (icpOf(a).score ?? -1) || (b.sales_rating ?? 0) - (a.sales_rating ?? 0)), [data, filters, me, q, pb]);

  const memberName = (id: string | null) => {
    const m = team.data?.find(t => t.user_id === id);
    return m ? m.full_name || m.email.split('@')[0] : '';
  };

  const update = async (id: string, patch: Partial<Opportunity>, msg?: string) => {
    // Moving to Closed asks for won/lost and the reason first.
    if (patch.stage === 'Closed' && Object.keys(patch).length === 1) { setClosingId(id); return; }
    const { error: e } = await supabase.from('opportunities').update(patch).eq('id', id);
    if (e) toast(isMigrationError(e.message) ? FLAG_MIGRATION : 'Could not save: ' + e.message);
    else { if (msg) toast(msg); reload(); }
  };
  const bulk = async (patch: Partial<Opportunity>, msg: string) => {
    const { error: e } = await supabase.from('opportunities').update(patch).in('id', [...picked]);
    if (e) toast(isMigrationError(e.message) ? FLAG_MIGRATION : 'Could not save: ' + e.message);
    else { toast(msg); reload(); }
  };

  const exportCsv = () => downloadCsv(`opportunity-pipeline-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Company', 'Priority', 'Score (of 100)', 'Category', 'Sub-category', 'Why they may need QA now', 'QA hiring', 'Sales rating', 'Source', 'Next follow-up', 'Expected close', 'Last contacted', 'Trigger', 'Fit', 'Priority', 'Stage', 'Owner', 'Next action', 'Notes', 'Contacts', 'News link', 'Updated'],
    rows.map(o => [o.company, icpOf(o).tier?.name ?? '', icpOf(o).score ?? '', o.vertical ?? '', o.subcategory ?? '', o.qa_reason ?? '', o.intel?.qa_hiring || o.hiring_qa || '', o.sales_rating ?? '', sourceOf(o), o.next_followup_date ?? '', o.expected_close_date ?? '', o.last_contacted_date ?? '', o.trigger, o.fit, o.priority, o.stage, memberName(o.owner_id), o.next_action, o.notes, (o.contacts ?? []).map(c => c.full_name).join('; '), o.signal?.url, o.updated_at.slice(0, 10)]));

  const open = rows.find(o => o.id === openId) ?? (data ?? []).find(o => o.id === openId);
  const closing = (data ?? []).find(o => o.id === closingId);
  const contactCount = (o: OppWithCount) => o.contacts?.length ?? 0;

  return (
    <>
      <PageHeader eyebrow="Pipeline" title={<>Opportunity Pipeline <span className="ml-1 rounded-full bg-brand-50 px-2.5 py-0.5 align-middle text-sm font-bold text-brand-600">{(data ?? []).length}</span></>}
        sub={data ? `${data.filter(o => o.stage !== 'Closed').length} open · ${data.filter(o => o.stage !== 'Closed' && icpOf(o).tier?.name === 'Top priority').length} top priority · ${data.filter(o => o.account_type === 'Existing client').length} existing clients · ${data.reduce((t, o) => t + (o.contacts?.length ?? 0), 0)} contacts` : 'Shared with the whole team.'}
        actions={<>
          <button className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" /> Add opportunity</button>
          <button className="btn" onClick={() => setUploading(true)}><Upload className="h-3.5 w-3.5" /> Upload accounts</button>
          <button className="btn" onClick={() => setAgency(true)} disabled={!data?.length}><Send className="h-3.5 w-3.5" /> {picked.size ? `Export ${picked.size} selected for agency` : 'Export for agency'}</button>
          <button className="btn" onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> Export CSV</button>
        </>} />

      {data && (
        <div className="mb-3">
          <FocusSourceCards counts={{ ...countBy(data, o => icpOf(o).tier?.name, sourceOf), ...hiringCounts(data) }} activeFocus={filters.tier} activeSource={filters.source}
            onFocus={v => setFilter('tier', v)} onSource={v => setFilter('source', v)}
            hiringActive={filters.tier === ':hiring'} onHiring={() => setFilter('tier', filters.tier === ':hiring' ? '' : ':hiring')} />
        </div>
      )}
      <FocusLegend />
      <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
        <input className="field min-w-[200px] flex-1" value={q} onChange={e => setQ(e.target.value)} placeholder="Search account, trigger, notes…" />
        <select className="field w-auto py-1.5 text-xs" value={filters.tier} onChange={e => setFilter('tier', e.target.value)} aria-label="Priority">
          <option value="">All priorities</option>
          {PRIORITY_LEVELS.map(t => <option key={t.name} value={t.name}>{t.icon} {t.name}</option>)}
          <option value=":hiring">Hiring QA now</option>
          <option value=":none">Not scored yet</option>
        </select>
        <select className="field w-auto max-w-[220px] py-1.5 text-xs" value={filters.vertical} onChange={e => setFilter('vertical', e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {pb.verticals.map(v => <optgroup key={v.name} label={v.name}><option value={v.name}>All {v.name}</option>{v.subcategories.split(';').map(x => x.trim()).filter(Boolean).map(sc => <option key={sc} value={`${v.name}|${sc}`}>{sc}</option>)}</optgroup>)}
        </select>
        <select className="field w-auto py-1.5 text-xs" value={filters.owner} onChange={e => setFilter('owner', e.target.value)} aria-label="Owner">
          <option value="">All owners</option>
          <option value="me">Assigned to me</option>
          <option value="none">Unassigned</option>
          {(team.data ?? []).filter(m => m.user_id !== me).map(m => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email.split('@')[0]}</option>)}
        </select>
        <select className="field w-auto py-1.5 text-xs" value={filters.stage} onChange={e => setFilter('stage', e.target.value)} aria-label="Stage">
          <option value="">All stages</option>
          <option value="open">All open (not closed)</option>
          {STAGES.map(st => <option key={st} value={st}>{st}</option>)}
        </select>
        <select className="field w-auto py-1.5 text-xs" value={filters.focus} onChange={e => setFilter('focus', e.target.value)} aria-label="Follow-up">
          <option value="">Any follow-up date</option>
          <option value=":due">Follow-up due (today or past)</option>
        </select>
        <select className="field w-auto py-1.5 text-xs" value={filters.source} onChange={e => setFilter('source', e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {SOURCES.map(x => <option key={x.value} value={x.value}>{x.value}</option>)}
        </select>
        {filtered && (
          <span className="flex items-center gap-2 text-xs text-gray-600">
            Showing <b>{rows.length}</b> of {(data ?? []).length}
            <button className="text-brand-600 hover:underline" onClick={() => { setQ(''); setFilters(noFilters); try { if (me) localStorage.removeItem(`pipelineFilters:${me}`); } catch { /* ignore */ } }}>Clear filters</button>
          </span>
        )}
        <div className="ml-auto flex rounded-lg border border-line p-0.5" role="group" aria-label="Layout">
          {(['board', 'table'] as const).map(l => (
            <button key={l} onClick={() => setLayout(l)} aria-pressed={layout === l}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${layout === l ? 'bg-brand-50 text-brand-600' : 'text-gray-500 hover:text-gray-800'}`}>
              {l === 'board' ? <Columns3 className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />} {l === 'board' ? 'Board' : 'Table'}
            </button>
          ))}
        </div>
      </div>

      {picked.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/60 p-2.5 text-xs">
          <b>{picked.size} account{picked.size === 1 ? '' : 's'} selected</b>
          <button className="btn-primary" onClick={() => setAgency(true)}><Send className="h-3.5 w-3.5" /> Export selected for agency</button>
          <button className="btn" onClick={() => setCampaign(true)}><Mail className="h-3.5 w-3.5" /> Add to email campaign</button>
          <select className="field w-auto py-1.5 text-xs" value="" aria-label="Set the source for the selected accounts"
            onChange={e => {
              const [k, v] = e.target.value.split('|'), n = picked.size;
              if (k === 'source') bulk({ source: v }, `${n} set to ${v}`);
            }}>
            <option value="">Mark selected…</option>
            <optgroup label="Source">{SOURCES.map(x => <option key={x.value} value={`source|${x.value}`}>{x.value}</option>)}</optgroup>
          </select>
          <button className="btn ml-auto" onClick={() => savePicked(new Set())}>Clear selection</button>
        </div>
      )}
      {error && <ErrorNote message={error} />}
      {loading ? <Spinner /> : rows.length === 0 ? (
        <div className="card"><Empty>No opportunities yet. Add one, or use “Pipeline” on a signal in the Intelligence Feed.</Empty></div>
      ) : layout === 'board' ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1050px] grid-cols-5 gap-3">
            {STAGES.map(stage => {
              const items = rows.filter(o => o.stage === stage);
              return (
                <section key={stage}
                  className={`flex min-h-[200px] flex-col rounded-xl bg-[#eef2f8] p-2 transition-colors ${dragId ? 'outline-dashed outline-1 outline-gray-300' : ''}`}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/plain');
                    const o = rows.find(r => r.id === id);
                    setDragId(null);
                    if (o && o.stage !== stage) update(id, { stage }, `${o.company} moved to ${stage}`);
                  }}
                  aria-label={`${stage} column`}
                >
                  <h3 className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-xs font-bold text-gray-700">
                    <span className={`h-2 w-2 rounded-full ${STAGE_ACCENT[stage]}`} /> {stage}
                    <span className="ml-auto rounded-full bg-white px-1.5 text-[10px] font-semibold text-gray-500">{items.length}</span>
                  </h3>
                  <div className="flex-1 space-y-2">
                    {items.map(o => (
                      <article key={o.id} draggable
                        onDragStart={e => { e.dataTransfer.setData('text/plain', o.id); setDragId(o.id); }}
                        onDragEnd={() => setDragId(null)}
                        onClick={() => setOpenId(o.id)}
                        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setOpenId(o.id)}
                        tabIndex={0}
                        className={`cursor-pointer rounded-lg border border-line bg-white p-3 shadow-[0_1px_2px_rgb(15_23_42/0.05)] hover:border-brand-500 ${dragId === o.id ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-start gap-1.5 text-[13px] font-bold leading-snug" onClick={e => e.stopPropagation()}>
                            <input type="checkbox" className="mt-0.5 accent-brand-500" checked={picked.has(o.id)} onChange={() => togglePick(o.id)} aria-label={`Select ${o.company}`} />
                            <span>{o.company}</span>
                          </label>
                          <span className="flex shrink-0 gap-1">
                            {o.closed_outcome && <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${o.closed_outcome === 'won' ? 'bg-teal-50 text-teal-700' : 'bg-red-50 text-red-700'}`}>{o.closed_outcome === 'won' ? 'Won' : 'Lost'}</span>}
                            {o.auto_created && <span className="flex items-center gap-0.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-600" title="Added automatically from a high-fit signal"><Sparkles className="h-2.5 w-2.5" />Auto</span>}
                            <TierBadge o={o} />
                          </span>
                        </div>
                        <Category o={o} />
                        <div className="mt-1 flex flex-wrap items-center gap-1"><SourceBadge o={o} />{(o.icp_breakdown?.qa_hiring_now?.met ?? o.hiring_qa === 'Yes') && <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-semibold text-white" title={o.intel?.qa_hiring}>Hiring QA</span>}{o.sales_rating ? <Stars value={o.sales_rating} size="h-3 w-3" /> : null}</div>
                        {(o.next_followup_date || o.expected_close_date) && <p className="mt-1 text-[10px] text-gray-500">{o.next_followup_date && <span className={followUpDue(o) ? 'font-semibold text-red-600' : ''}>Follow up {fmtDay(o.next_followup_date)}</span>}{o.next_followup_date && o.expected_close_date && ' · '}{o.expected_close_date && <>Close {fmtDay(o.expected_close_date)}</>}</p>}
                        {o.qa_reason ? <p className="mt-1 line-clamp-3 text-[11px] text-gray-700"><b className="text-brand-600">QA:</b> {o.qa_reason}</p> : o.trigger && <p className="mt-1 line-clamp-2 text-[11px] text-gray-600">{o.trigger}</p>}
                        {o.next_action && <p className="mt-2 line-clamp-2 text-[11px] text-gray-500"><span className="font-semibold text-gray-600">Next:</span> {o.next_action}</p>}
                        {o.poc && <PocLine poc={o.poc} />}
                        <PeopleList people={o.contacts ?? []} skip={o.poc?.full_name} max={2} onMore={() => setOpenId(o.id)} />
                        <div className="mt-2 flex items-center gap-2 text-[10px] text-gray-500">
                          <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {contactCount(o)}</span>
                          <span className="truncate">{memberName(o.owner_id) || 'Unassigned'}</span>
                          <span className="ml-auto shrink-0">{timeAgo(o.updated_at)}</span>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <div className="flex justify-end border-b border-line px-3 py-1.5"><label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" className="accent-brand-500" checked={moreCols} onChange={e => setMoreCols(e.target.checked)} /> Show all columns (dates, revenue, locations, priority…)</label></div>
          <table className={`w-full ${moreCols ? 'min-w-[3100px]' : 'min-w-[1400px]'}`}>
            <thead>
              <tr>
                <th className="th w-8"><input type="checkbox" className="accent-brand-500" aria-label="Select all accounts shown"
                  checked={rows.length > 0 && rows.every(o => picked.has(o.id))}
                  onChange={e => { const n = new Set(picked); rows.forEach(o => (e.target.checked ? n.add(o.id) : n.delete(o.id))); savePicked(n); }} /></th>
                <th className="th">Account · category</th><th className="th">Priority · score</th><th className="th">Why they may need QA now</th><th className="th">QA hiring</th><th className="th">Sales rating</th><th className="th">Key people</th><th className="th">Stage</th><th className="th">Owner</th><th className="th" title={DATES[0].hint}>{DATES[0].label}</th>
                {moreCols && <><th className="th">Source</th>{DATES.slice(1).map(d => <th key={d.key} className="th" title={d.hint}>{d.label}</th>)}<th className="th">Retail division</th><th className="th">Trigger / hypothesis</th>
                <th className="th">Annual revenue</th><th className="th">Employees</th><th className="th">Headquarters · locations</th><th className="th">GCC</th><th className="th">Hiring for QA</th>
                <th className="th">News fit band</th><th className="th">Next action</th></>}
              </tr>
            </thead>
            <tbody>
              {rows.map(o => (
                <tr key={o.id} className={`hover:bg-[#f8fafc] ${picked.has(o.id) ? 'bg-brand-50/40' : ''}`}>
                  <td className="td"><input type="checkbox" className="accent-brand-500" checked={picked.has(o.id)} onChange={() => togglePick(o.id)} aria-label={`Select ${o.company}`} /></td>
                  <td className="td">
                    <button className="text-left font-bold hover:text-brand-600" onClick={() => setOpenId(o.id)}>{o.company}</button>
                    {o.account_type === 'Existing client' && <div className="mt-0.5"><span className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">Existing client</span></div>}
                    {o.company_website && <a href={o.company_website.startsWith('http') ? o.company_website : `https://${o.company_website}`} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-brand-600 hover:underline">{o.company_website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}
                    <Category o={o} />
                  </td>
                  <td className="td"><TierBadge o={o} /></td>
                  <td className="td max-w-[320px] text-xs">{o.qa_reason || <span className="text-gray-400">{o.qa_checked_at ? 'No QA evidence found' : '—'}</span>}</td>
                  <td className="td min-w-[150px] max-w-[220px]"><QaHiring o={o} /></td>
                  <td className="td"><Stars value={o.sales_rating} onChange={v => update(o.id, { sales_rating: v }, v ? `${o.company}: rated ${v} of 5` : 'Rating cleared')} /></td>
                  <td className="td min-w-[170px]">
                    {o.poc && <PocLine poc={o.poc} />}
                    <PeopleList people={o.contacts ?? []} skip={o.poc?.full_name} onMore={() => setOpenId(o.id)} />
                  </td>
                  <td className="td"><StageSelect value={o.stage} onChange={v => update(o.id, { stage: v }, 'Stage updated')} /></td>
                  <td className="td"><OwnerSelect team={team.data ?? []} value={o.owner_id} onChange={v => update(o.id, { owner_id: v }, 'Owner updated')} /></td>
                  <td className="td"><DateInput value={o[DATES[0].key]} due={followUpDue(o)} onChange={v => update(o.id, { [DATES[0].key]: v } as Partial<Opportunity>, `${DATES[0].label} ${v ? 'set' : 'cleared'}`)} /></td>
                  {moreCols && <>
                  <td className="td"><SourceBadge o={o} /></td>
                  {DATES.slice(1).map(d => <td key={d.key} className="td"><DateInput value={o[d.key]} onChange={v => update(o.id, { [d.key]: v } as Partial<Opportunity>, `${d.label} ${v ? 'set' : 'cleared'}`)} /></td>)}
                  <td className="td text-xs">{o.retail_division || <Dash o={o} />}</td>
                  <td className="td max-w-[280px]">{o.trigger}{o.fit && <div className="mt-1 text-[11px] text-gray-500">Fit: {o.fit}</div>}</td>
                  <td className="td max-w-[160px] text-xs">{o.annual_revenue || <Dash o={o} />}</td>
                  <td className="td max-w-[130px] text-xs">{o.employee_size || <Dash o={o} />}</td>
                  <td className="td max-w-[230px] text-xs">{o.headquarters ? <b className="font-semibold">{o.headquarters}</b> : <Dash o={o} />}{o.locations && <LocationList text={o.locations} />}</td>
                  <td className="td text-xs">{o.gcc_status ? <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${o.gcc_status === 'GCC' ? 'bg-sky-50 text-sky-700' : 'bg-gray-100 text-gray-600'}`}>{o.gcc_status}</span> : <Dash o={o} />}</td>
                  <td className="td text-xs">{o.hiring_qa ? <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${o.hiring_qa === 'Yes' ? 'bg-teal-50 text-teal-700' : 'bg-gray-100 text-gray-600'}`}>{o.hiring_qa}</span> : <Dash o={o} />}</td>
                  <td className="td"><PrioritySelect value={o.priority} onChange={v => update(o.id, { priority: v }, 'Priority updated')} />
                    {scoreOf(o) != null && <div className="mt-1 text-[10px] text-gray-500" title="The news fit score sets this High / Medium / Low band only. Top priority, Must watch and Nurture come from the account score out of 100.">News fit score {scoreOf(o)}</div>}</td>
                  <td className="td max-w-[220px]">{o.next_action || '—'}</td>
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-[#6c788a]">
        Fit and priority are hypotheses. Validate need, budget, authority, timing and procurement before calling an opportunity sales-qualified. Every change is recorded with who made it.
      </p>

      {adding && (
        <AddOpportunityDialog onClose={() => setAdding(false)}
          onSaved={id => { setAdding(false); toast('Opportunity added'); reload(); setOpenId(id); }} />
      )}
      {open && (
        <OpportunityPanel opp={open} team={team.data ?? []} memberName={memberName}
          onClose={() => setOpenId(null)} onChange={reload}
          onUpdate={(patch, msg) => update(open.id, patch, msg)}
          onCloseRequested={() => setClosingId(open.id)} />
      )}
      {campaign && <AddToCampaignDialog opps={(data ?? []).filter(o => picked.has(o.id))} onClose={() => setCampaign(false)} onDone={() => { setCampaign(false); reload(); }} />}
      {uploading && <UploadAccountsDialog existing={data ?? []} onClose={() => setUploading(false)} onDone={() => { setUploading(false); reload(); }} />}
      {agency && <PipelineAgencyExportDialog opps={(data ?? []).filter(o => !picked.size || picked.has(o.id))} picked={picked.size > 0} onClose={() => setAgency(false)} onExported={reload} />}
      {closing && <CloseDialog opp={closing} onClose={() => setClosingId(null)} onDone={reload} />}
    </>
  );
}

/** The account's fit score: from its news signal, or from the account lookup (e.g. uploaded clients). */
const scoreOf = (o: Opportunity) => o.signal?.fit_score ?? o.fit_score ?? null;
/** All locations, one country per line; long lists fold behind "show all". */
function LocationList({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const parts = text.split(/;\s*/).map(x => x.trim()).filter(Boolean);
  const shown = all ? parts : parts.slice(0, 4);
  return (
    <ul className="mt-0.5 space-y-0.5 text-[11px] text-gray-600">
      {shown.map((p, i) => <li key={i}>{p}</li>)}
      {parts.length > 4 && <li><button className="text-brand-600 hover:underline" onClick={() => setAll(v => !v)}>{all ? 'Show less' : `Show all ${parts.length}`}</button></li>}
    </ul>
  );
}

/** Empty profile cell: "looking up…" until the account has been researched. */
function Dash({ o }: { o: Opportunity }) {
  return o.enriched_at ? <span className="text-gray-300">—</span> : <span className="text-[10px] italic text-gray-400">to be looked up</span>;
}

/** The people saved on an opportunity, most important first, by name and what they are to us. */
function PeopleList({ people, skip, max = 3, onMore }: { people: ContactLite[]; skip?: string; max?: number; onMore: () => void }) {
  const list = people.filter(c => !c.do_not_contact && c.full_name !== skip).sort((a, b) => whoTheyAre(a.role).rank - whoTheyAre(b.role).rank);
  if (!list.length) return skip ? null : <span className="text-[11px] text-gray-400">No one yet</span>;
  return (
    <ul className="mt-1 space-y-0.5 text-[11px]">
      {list.slice(0, max).map(c => (
        <li key={c.full_name} className="leading-snug">
          <span className="font-semibold text-gray-800">{c.full_name}</span>
          {c.agency_sent_at && <span className="ml-1 rounded bg-gray-100 px-1 text-[9px] font-semibold text-gray-500" title={`Sent to agency ${formatDate(c.agency_sent_at)}`}>sent</span>}
          {c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="ml-1 font-semibold text-[#0a66c2] hover:underline" aria-label={`${c.full_name} on LinkedIn`}>in</a>}
          <span className="block text-gray-500">{c.role ? `${c.role} · ` : ''}<RoleBadge contact={c} /></span>
        </li>
      ))}
      {list.length > max && <li><button className="text-brand-600 hover:underline" onClick={e => { e.stopPropagation(); onMore(); }}>+{list.length - max} more</button></li>}
    </ul>
  );
}

/** Point of contact: name, role and a tap-to-call phone number. */
function PocLine({ poc }: { poc: NonNullable<Opportunity['poc']> }) {
  return (
    <div className="mt-2 flex gap-1.5 rounded-md bg-[#f4f7fb] px-2 py-1.5 text-[11px]">
      <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-500" />
      <div className="min-w-0">
        <div className="truncate"><span className="font-semibold text-gray-800">{poc.full_name}</span>{poc.role ? <span className="text-gray-500"> · {poc.role}</span> : null}</div>
        {poc.phone && (
          <a href={`tel:${poc.phone.replace(/\s+/g, '')}`} onClick={e => e.stopPropagation()}
            className="mt-0.5 inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline" title={`Call ${poc.full_name}`}>
            <Phone className="h-3 w-3" />{poc.phone}
          </a>
        )}
      </div>
    </div>
  );
}

function PrioritySelect({ value, onChange }: { value: Opportunity['priority']; onChange: (v: Opportunity['priority']) => void }) {
  return (
    <select className="field py-1 text-xs" value={value} onChange={e => onChange(e.target.value as Opportunity['priority'])} aria-label="Priority">
      {PRIORITIES.map(p => <option key={p}>{p}</option>)}
    </select>
  );
}
function StageSelect({ value, onChange }: { value: Opportunity['stage']; onChange: (v: Opportunity['stage']) => void }) {
  return (
    <select className="field py-1 text-xs" value={value} onChange={e => onChange(e.target.value as Opportunity['stage'])} aria-label="Stage">
      {STAGES.map(s => <option key={s}>{s}</option>)}
    </select>
  );
}
function OwnerSelect({ team, value, onChange }: { team: TeamMember[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <select className="field py-1 text-xs" value={value ?? ''} onChange={e => onChange(e.target.value || null)} aria-label="Owner">
      <option value="">Unassigned</option>
      {team.map(m => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email}</option>)}
    </select>
  );
}

/** Everything about one opportunity: editable details, contacts and change history. */
function OpportunityPanel({ opp, team, memberName, onClose, onChange, onUpdate, onCloseRequested }: {
  opp: OppWithCount; team: TeamMember[]; memberName: (id: string | null) => string;
  onClose: () => void; onChange: () => void; onUpdate: (patch: Partial<Opportunity>, msg?: string) => void;
  onCloseRequested: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<'details' | 'brief' | 'contacts' | 'calls' | 'proposal' | 'history'>('details');
  const pickForm = (o: Opportunity) => ({ trigger: o.trigger, fit: o.fit, next_action: o.next_action, notes: o.notes, account_type: o.account_type ?? 'Prospect', company_website: o.company_website ?? '', retail_division: o.retail_division ?? '', annual_revenue: o.annual_revenue ?? '', employee_size: o.employee_size ?? '', headquarters: o.headquarters ?? '', locations: o.locations ?? '', gcc_status: o.gcc_status ?? '', hiring_qa: o.hiring_qa ?? '' });
  const [form, setForm] = useState(pickForm(opp));
  const [addingContact, setAddingContact] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [outreach, setOutreach] = useState(false);
  const contacts = useQuery<Contact[]>(() =>
    supabase.from('contacts').select('*').or(`opportunity_id.eq.${opp.id},company.ilike."${opp.company.replace(/["\\]/g, '')}"`).order('created_at'), [opp.id, opp.company]);
  const history = useQuery<OpportunityActivity[]>(() =>
    supabase.from('opportunity_activity').select('*').eq('opportunity_id', opp.id).order('created_at', { ascending: false }).limit(50), [opp.id, opp.updated_at]);

  useEffect(() => { setForm(pickForm(opp)); setAddingContact(false); setEditing(null); }, [opp.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setForm(pickForm(opp)); }, [opp.enriched_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(form) !== JSON.stringify(pickForm(opp));
  const [lookingUp, setLookingUp] = useState(false);
  const lookUp = async () => {
    setLookingUp(true);
    await supabase.from('opportunities').update({ enriched_at: null }).eq('id', opp.id);
    const { error } = await supabase.rpc('radar_request_enrichment');
    setLookingUp(false);
    toast(error ? 'Could not start the lookup: ' + error.message : 'Looking up the account now: details appear in a few minutes (reload the page).');
    onChange();
  };

  const removeContact = async (c: Contact) => {
    if (!confirm(`Delete ${c.full_name}?`)) return;
    const { error } = await supabase.from('contacts').delete().eq('id', c.id);
    if (error) toast('Could not delete: ' + error.message); else { toast('Contact deleted'); contacts.reload(); onChange(); }
  };

  const tabs = [
    { id: 'details' as const, label: 'Details' },
    { id: 'brief' as const, label: 'Brief' },
    { id: 'contacts' as const, label: `Contacts (${contacts.data?.length ?? opp.contacts?.length ?? 0})` },
    { id: 'calls' as const, label: 'Call notes' },
    { id: 'proposal' as const, label: 'Proposal' },
    { id: 'history' as const, label: 'History' },
  ];

  return (
    <SidePanel title={opp.company} onClose={onClose}
      subtitle={<>Added {formatDate(opp.created_at)} · updated {timeAgo(opp.updated_at)}{opp.created_by ? ` · by ${memberName(opp.created_by)}` : ''}</>}>
      <button className="btn-primary mb-4 w-full" onClick={() => setOutreach(true)}>
        <Send className="h-3.5 w-3.5" /> Draft outreach{opp.poc ? ` to ${opp.poc.full_name}` : ''}
      </button>
      {outreach && (
        <OutreachDialog title={opp.company} opportunityId={opp.id} signalId={opp.signal_id}
          contact={(() => { const c = (contacts.data ?? []).find(x => x.id === opp.primary_contact_id); return c ? { name: c.full_name, role: c.role, email: c.email, buying_role: c.buying_role } : opp.poc ? { name: opp.poc.full_name, role: opp.poc.role, email: opp.poc.email } : null; })()}
          people={(contacts.data ?? []).filter(c => !c.do_not_contact)}
          onClose={() => setOutreach(false)} />
      )}
      <QaIntelSection o={opp} onRate={onUpdate} />
      <div className="mb-4 grid grid-cols-3 gap-2">
        <div><label className="label">Stage</label><StageSelect value={opp.stage} onChange={v => onUpdate({ stage: v }, 'Stage updated')} /></div>
        <div><label className="label">News fit band</label><PrioritySelect value={opp.priority} onChange={v => onUpdate({ priority: v }, 'News fit band updated')} /></div>
        <div><label className="label">Owner</label><OwnerSelect team={team} value={opp.owner_id} onChange={v => onUpdate({ owner_id: v }, 'Owner updated')} /></div>
      </div>
      <div className="mb-4 space-y-2 rounded-lg border border-line p-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label">Priority</label><TierBadge o={opp} />
            {icpOf(opp).tier && <p className="mt-1 text-[11px] text-gray-500">{icpOf(opp).tier!.meaning}</p>}</div>
          <div><label className="label">Source</label>
            <select className="field w-full py-1 text-xs" value={sourceOf(opp)} onChange={e => onUpdate({ source: e.target.value }, 'Source updated')}>
              {SOURCES.map(x => <option key={x.value} value={x.value}>{x.value}</option>)}
            </select></div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DATES.map(d => <div key={d.key}><label className="label" title={d.hint}>{d.label}</label>
            <DateInput value={opp[d.key as DateKey]} due={d.key === 'next_followup_date' && followUpDue(opp)} onChange={v => onUpdate({ [d.key]: v } as Partial<Opportunity>, `${d.label} ${v ? 'set' : 'cleared'}`)} /></div>)}
        </div>
      </div>

      {opp.closed_outcome && (
        <div className={`mb-4 rounded-lg p-3 text-xs ${opp.closed_outcome === 'won' ? 'bg-teal-50 text-teal-800' : 'bg-red-50 text-red-800'}`}>
          <b>{opp.closed_outcome === 'won' ? 'Won' : 'Lost'}</b>{opp.close_category ? ` · ${opp.close_category}` : ''}{opp.closed_at ? ` · ${formatDate(opp.closed_at)}` : ''}
          {opp.close_reason && <div className="mt-1">{opp.close_reason}</div>}
          {opp.close_lesson && <div className="mt-1"><b>Lesson:</b> {opp.close_lesson}</div>}
        </div>
      )}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold ${tab === t.id ? 'border-brand-500 text-brand-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'details' && (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); onUpdate(form, 'Saved'); }}>
          <div>
            <label className="label">Point of contact</label>
            {opp.poc ? <PocLine poc={opp.poc} /> : (
              <button type="button" className="mt-1 flex items-center gap-1 text-xs text-brand-600 hover:underline" onClick={() => { setTab('contacts'); setAddingContact(true); }}>
                <UserPlus className="h-3.5 w-3.5" /> Add a point of contact
              </button>
            )}
          </div>
          <div><label className="label">Trigger / hypothesis</label><textarea className="field min-h-[64px]" value={form.trigger} onChange={e => setForm({ ...form, trigger: e.target.value })} /></div>
          {opp.signal && (
            <a href={opp.signal.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-brand-600 hover:underline">
              Source article <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <div><label className="label">Potential AlgoShack fit</label><input className="field" value={form.fit} onChange={e => setForm({ ...form, fit: e.target.value })} /></div>
          <section className="rounded-xl border border-line p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold"><Building2 className="h-3.5 w-3.5 text-brand-500" /> Company profile</h3>
              <span className="flex items-center gap-2 text-[11px] text-gray-500">
                {opp.enriched_at ? `Looked up ${timeAgo(opp.enriched_at)}` : 'Not looked up yet'}
                <button type="button" className="btn py-1 text-[11px]" onClick={lookUp} disabled={lookingUp}><RefreshCw className="h-3 w-3" /> {opp.enriched_at ? 'Look up again' : 'Look up now'}</button>
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label className="label">Account type</label><select className="field" value={form.account_type} onChange={e => setForm({ ...form, account_type: e.target.value })}><option>Prospect</option><option>Existing client</option></select></div>
              <div><label className="label">Retail division</label><select className="field" value={form.retail_division} onChange={e => setForm({ ...form, retail_division: e.target.value })}><option value="">Not set</option>{RETAIL_DIVISIONS.map(d => <option key={d}>{d}</option>)}</select></div>
              <div><label className="label">Website</label><input className="field" value={form.company_website} onChange={e => setForm({ ...form, company_website: e.target.value })} placeholder="company.com" /></div>
              <div><label className="label">Annual revenue</label><input className="field" value={form.annual_revenue} onChange={e => setForm({ ...form, annual_revenue: e.target.value })} placeholder="e.g. ₹2,340 crore (FY25)" /></div>
              <div><label className="label">Employee size</label><input className="field" value={form.employee_size} onChange={e => setForm({ ...form, employee_size: e.target.value })} placeholder="e.g. 1,001–5,000" /></div>
              <div><label className="label">Headquarters</label><input className="field" value={form.headquarters} onChange={e => setForm({ ...form, headquarters: e.target.value })} placeholder="City, country" /></div>
              <div className="sm:col-span-2"><label className="label">Locations (all, separated by “;”)</label><textarea className="field min-h-[80px]" value={form.locations} onChange={e => setForm({ ...form, locations: e.target.value })} placeholder="India: Kerala, Karnataka (Bengaluru tech centre); UAE: Dubai; USA: New Jersey" /></div>
              <div><label className="label">GCC / Non-GCC</label><select className="field" value={form.gcc_status} onChange={e => setForm({ ...form, gcc_status: e.target.value })}><option value="">Not known</option><option>GCC</option><option>Non-GCC</option></select></div>
              <div><label className="label">Hiring for QA</label><select className="field" value={form.hiring_qa} onChange={e => setForm({ ...form, hiring_qa: e.target.value })}><option value="">Not known</option><option>Yes</option><option>No</option></select></div>
            </div>
            {!opp.signal && (opp.fit_score != null || opp.score_reason) && (
              <div className="mt-2 rounded-lg bg-[#f8fafc] p-2 text-[11px] text-gray-700">
                <b>News fit score {opp.fit_score ?? '—'}</b> <span className="text-gray-500">(not the priority: that comes from the score out of 100 above)</span>{opp.score_reason ? ` · ${opp.score_reason}` : ''}
                {opp.score_improvement && <div className="mt-0.5"><b>To improve:</b> {opp.score_improvement}</div>}
              </div>
            )}
            {opp.profile_sources && (
              <details className="mt-2 text-[11px]"><summary className="cursor-pointer text-brand-600">Sources</summary>
                <ul className="mt-1 space-y-0.5">{opp.profile_sources.split('\n').filter(Boolean).map(u => <li key={u} className="truncate"><a href={u} target="_blank" rel="noreferrer" className="text-gray-600 hover:underline">{u}</a></li>)}</ul>
              </details>
            )}
          </section>
          <div><label className="label">Next action</label><input className="field" value={form.next_action} onChange={e => setForm({ ...form, next_action: e.target.value })} /></div>
          <div><label className="label">Notes</label><textarea className="field min-h-[140px]" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Discovery notes, timing, objections…" /></div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" disabled={!dirty} onClick={() => setForm(pickForm(opp))}>Discard</button>
            <button className="btn-primary" disabled={!dirty}>Save changes</button>
          </div>
        </form>
      )}

      {tab === 'contacts' && (
        <div className="space-y-2">
          <FindRightPerson opp={opp} contacts={contacts.data ?? []} onAdded={() => { contacts.reload(); onChange(); }} />
          <PeopleInNews opp={opp} contacts={contacts.data ?? []} onAdded={() => { contacts.reload(); onChange(); }} />
          {addingContact || editing ? (
            <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3">
              <ContactForm
                initial={editing ?? emptyContact(opp.company, opp.id)}
                contactId={editing?.id}
                lockCompany
                onCancel={() => { setAddingContact(false); setEditing(null); }}
                onSaved={async c => {
                  if (!editing && !opp.primary_contact_id) {
                    await supabase.from('opportunities').update({ primary_contact_id: c.id }).eq('id', opp.id);
                  }
                  toast(editing ? 'Contact saved' : `${c.full_name} added${!editing && !opp.primary_contact_id ? ' as point of contact' : ''}`);
                  setAddingContact(false); setEditing(null); contacts.reload(); onChange();
                }}
              />
            </div>
          ) : (
            <button className="btn-primary" onClick={() => setAddingContact(true)}><UserPlus className="h-3.5 w-3.5" /> Add contact</button>
          )}
          {contacts.error && <ErrorNote message={contacts.error.includes('contacts') ? 'Contacts are not set up yet: run supabase/migrations/002_contacts.sql in Supabase.' : contacts.error} />}
          {(contacts.data ?? []).length > 0 && <BuyingCommittee contacts={contacts.data ?? []} company={opp.company} />}
          {contacts.loading ? <Spinner /> : (contacts.data ?? []).length === 0 && !addingContact ? (
            <p className="py-4 text-center text-xs text-gray-500">No contacts yet. Add the people you are talking to, or plan to reach.</p>
          ) : (contacts.data ?? []).map(c => (
            <ContactCard key={c.id} contact={c} onEdit={() => setEditing(c)} onDelete={() => removeContact(c)}
              isPrimary={opp.primary_contact_id === c.id}
              onToggleDoNotContact={async () => {
                const { error } = await supabase.from('contacts').update({ do_not_contact: !c.do_not_contact }).eq('id', c.id);
                if (error) toast(error.message.includes('do_not_contact') ? 'Run migration 005 in Supabase first' : 'Could not save: ' + error.message);
                else { toast(c.do_not_contact ? 'Contact allowed again' : 'Marked as do not contact'); contacts.reload(); }
              }}
              onMakePrimary={() => onUpdate({ primary_contact_id: c.id }, `${c.full_name} is now the point of contact`)} />
          ))}
        </div>
      )}

      {tab === 'brief' && <BriefTab opp={opp} onChange={onChange} />}
      {tab === 'calls' && <CallNotesTab opp={opp} onUpdate={onUpdate} onChange={() => { contacts.reload(); onChange(); }} onCloseRequested={onCloseRequested} />}
      {tab === 'proposal' && <ProposalTab opp={opp} onChange={onChange} />}

      {tab === 'history' && (
        history.loading ? <Spinner /> : (
          <ol className="space-y-3">
            {(history.data ?? []).map(h => (
              <li key={h.id} className="border-l-2 border-line pl-3 text-xs">
                <div className="text-gray-500">{formatDate(h.created_at)} {new Date(h.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {memberName(h.actor_id) || 'System'}</div>
                <div className="mt-0.5 text-gray-800">{describeChange(h.change, memberName)}</div>
              </li>
            ))}
            {(history.data ?? []).length === 0 && <p className="text-xs text-gray-500">No changes recorded yet.</p>}
          </ol>
        )
      )}
    </SidePanel>
  );
}

const FIELD_LABELS: Record<string, string> = {
  stage: 'Stage', priority: 'Priority', closed_outcome: 'Outcome', owner_id: 'Owner', next_action: 'Next action', notes: 'Notes', trigger: 'Trigger', fit: 'Fit', company: 'Company',
};
function describeChange(change: OpportunityActivity['change'], memberName: (id: string | null) => string): string {
  if ('created' in change) return 'Created the opportunity';
  const parts = Object.entries(change).filter(([k]) => FIELD_LABELS[k]).map(([k, v]) => {
    const to = (v as { to: unknown }).to;
    if (k === 'owner_id') return `Owner → ${memberName(to as string) || 'Unassigned'}`;
    if (k === 'notes') return 'Edited notes';
    return `${FIELD_LABELS[k]} → ${String(to ?? '')}`;
  });
  return parts.join(' · ') || 'Updated';
}

export function AddOpportunityDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState({ company: '', trigger: '', fit: '', priority: 'Medium', next_action: 'Research account and map decision-maker' });
  const [poc, setPoc] = useState({ full_name: '', role: '', phone: '', email: '' });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (poc.email && !/^\S+@\S+\.\S+$/.test(poc.email.trim())) return setErr('The contact email does not look right.');
    if ((poc.phone || poc.email || poc.role) && !poc.full_name.trim()) return setErr('Add the contact\'s name, or clear the contact fields.');
    setSaving(true);
    const company = f.company.trim();
    const { data: dup } = await supabase.from('opportunities').select('id, owner_id').ilike('company', company.replace(/[%_\\]/g, '')).neq('stage', 'Closed').limit(1);
    if (dup?.length) { setSaving(false); return setErr(`${company} is already in the pipeline. Open it there instead of adding it again.`); }
    const { data, error } = await supabase.from('opportunities').insert({ ...f, company, source: 'Manually added' }).select('id').single();
    if (error) { setSaving(false); return setErr(error.message); }
    if (poc.full_name.trim()) {
      const { data: c, error: ce } = await supabase.from('contacts')
        .insert({ company, opportunity_id: data.id, full_name: poc.full_name.trim(), role: poc.role.trim(), phone: poc.phone.trim(), email: poc.email.trim() })
        .select('id').single();
      if (!ce && c) await supabase.from('opportunities').update({ primary_contact_id: c.id }).eq('id', data.id);
    }
    setSaving(false);
    onSaved(data.id);
  };
  return (
    <Dialog title="Add opportunity" onClose={onClose} wide>
      <form onSubmit={save} className="space-y-3">
        <div><label className="label">Company / account *</label><input className="field" required autoFocus value={f.company} onChange={e => setF({ ...f, company: e.target.value })} /></div>
        <div><label className="label">Business trigger</label><input className="field" value={f.trigger} onChange={e => setF({ ...f, trigger: e.target.value })} placeholder="e.g. Six-city store expansion" /></div>
        <div><label className="label">Potential fit</label><input className="field" value={f.fit} onChange={e => setF({ ...f, fit: e.target.value })} placeholder="e.g. POS and omnichannel testing" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Priority</label>
            <select className="field" value={f.priority} onChange={e => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></div>
          <div><label className="label">Next action</label><input className="field" value={f.next_action} onChange={e => setF({ ...f, next_action: e.target.value })} /></div>
        </div>
        <fieldset className="rounded-xl border border-line p-3">
          <legend className="px-1 text-xs font-semibold text-gray-600">Point of contact (optional)</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Name</label><input className="field" value={poc.full_name} onChange={e => setPoc({ ...poc, full_name: e.target.value })} /></div>
            <div><label className="label">Role / title</label><input className="field" value={poc.role} onChange={e => setPoc({ ...poc, role: e.target.value })} placeholder="e.g. CIO" /></div>
            <div><label className="label">Phone</label><input className="field" type="tel" value={poc.phone} onChange={e => setPoc({ ...poc, phone: e.target.value })} placeholder="+91 98450 12345" /></div>
            <div><label className="label">Email</label><input className="field" type="email" value={poc.email} onChange={e => setPoc({ ...poc, email: e.target.value })} placeholder="name@company.com" /></div>
          </div>
        </fieldset>
        {err && <ErrorNote message={err} />}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Add opportunity'}</button>
        </div>
      </form>
    </Dialog>
  );
}
