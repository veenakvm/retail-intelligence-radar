import { basedIn, linkedInSearchUrl } from '../lib/linkedin';
import { useEffect, useMemo, useState } from 'react';
import { Columns3, Download, FileInput, List, ListChecks, Mail, Pencil, Search, Send, Table2, Upload, UserPlus, X } from 'lucide-react';
import { AgencyExportDialog } from '../components/agencyExport';
import { RoleBadge } from '../components/buyingRole';
import { usePlaybook } from '../lib/playbookStore';
import { buyingRoleOf } from '../lib/icpPlaybook';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { downloadCsv } from '../lib/format';
import type { Contact } from '../lib/types';
import { whoTheyAre } from '../lib/icp';
import { Empty, ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';
import { Dialog } from '../components/overlay';
import { ContactCard, ContactForm, emptyContact } from '../components/contacts';
import { BulkImportDialog } from '../components/bulkImport';
import { startCampaign } from '../components/campaignAdd';
import { FocusSourceCards, countBy } from '../components/focusCards';
import { CONTACT_SOURCE_MEANING, FOCUS, SOURCES, contactSourceOf, focusOf, focusRank, sourceStyle } from '../lib/focus';
import { priorityName } from '../components/qaIntel';
import type { Opportunity } from '../lib/types';

/** Contact stages, like the pipeline. Drag cards between them. */
export const CONTACT_STAGES = [
  { title: 'New', hint: 'Found, no email or phone yet', dot: 'bg-gray-400' },
  { title: 'Ready to contact', hint: 'Email or phone known', dot: 'bg-amber-400' },
  { title: 'Contacted', hint: 'First email, call or LinkedIn sent', dot: 'bg-brand-500' },
  { title: 'Responded', hint: 'Replied or connected', dot: 'bg-sky-400' },
  { title: 'Meeting booked', hint: 'Meeting in the calendar', dot: 'bg-teal-500' },
  { title: 'Not interested', hint: 'Said no or asked not to be contacted', dot: 'bg-red-400' },
];
function FocusTag({ v }: { v: string }) {
  const f = focusOf(v);
  return f ? <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${f.badge}`} title={`Account priority: ${f.meaning}`}>{f.icon} {f.value}</span> : null;
}
function SourceTag({ c }: { c: Contact }) {
  const v = contactSourceOf(c);
  return <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sourceStyle(v)}`} title={c.source || CONTACT_SOURCE_MEANING[v]}>{v}</span>;
}
const stageOf = (c: Contact) => c.stage || (c.email || c.phone ? 'Ready to contact' : 'New');

export default function Contacts({ openNew, onNewHandled }: { openNew?: boolean; onNewHandled?: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [company, setCompany] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [bulk, setBulk] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [layout, setLayout] = useState<'board' | 'table' | 'list'>(() => { try { return (localStorage.getItem('contactsLayout') as 'board' | 'table' | 'list') || 'board'; } catch { return 'board'; } });
  const [stage, setStage] = useState('');
  const [emailFilter, setEmailFilter] = useState('');
  const [focusFilter, setFocusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [basedFilter, setBasedFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const pb = usePlaybook();
  const roleLabel = (c: Contact) => pb.roles.find(r => r.key === buyingRoleOf(c, pb))?.name ?? '';
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const togglePick = (id: string) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => { try { localStorage.setItem('contactsLayout', layout); } catch { /* private mode */ } }, [layout]);
  const [agency, setAgency] = useState(false);
  const [agencyOut, setAgencyOut] = useState(false);

  useEffect(() => { if (openNew) { setAdding(true); onNewHandled?.(); } }, [openNew, onNewHandled]);

  const { data, error, loading, reload } = useQuery<Contact[]>(() =>
    supabase.from('contacts').select('*').order('company').order('full_name'), []);
  const opps = useQuery<(Opportunity & { contacts?: { role: string; do_not_contact?: boolean }[] })[]>(async () => {
    const r = await supabase.from('opportunities').select('*, contacts(role, do_not_contact)');
    return r.error ? supabase.from('opportunities').select('id, company, stage') : r;
  }, []);
  // A contact's priority is its account's (linked account, else the account with the same company name).
  const accountFocus = useMemo(() => {
    const pri = (o: NonNullable<typeof opps.data>[number]) => priorityName(o) ?? '';
    const byId = new Map((opps.data ?? []).map(o => [o.id, pri(o)])), byName = new Map((opps.data ?? []).map(o => [o.company.toLowerCase(), pri(o)]));
    return (c: Contact) => (c.opportunity_id && byId.get(c.opportunity_id)) || byName.get(c.company.toLowerCase()) || '';
  }, [opps.data]);

  const companies = useMemo(() => [...new Set([...(data ?? []).map(c => c.company), ...(opps.data ?? []).filter(o => o.stage !== 'Closed').map(o => o.company)])].sort(), [data, opps.data]);
  const rows = (data ?? []).filter(c =>
    (!company || c.company === company) &&
    (!stage || stageOf(c) === stage) &&
    (!emailFilter || (emailFilter === 'with' ? !!c.email : !c.email)) &&
    (!focusFilter || (focusFilter === ':any' ? ['Top priority', 'Must watch'].includes(accountFocus(c)) : accountFocus(c) === focusFilter)) &&
    (!sourceFilter || contactSourceOf(c) === sourceFilter) &&
    (!roleFilter || (roleFilter === ':none' ? !buyingRoleOf(c, pb) : buyingRoleOf(c, pb) === roleFilter)) &&
    (!basedFilter || basedIn(c.location) === basedFilter || (basedFilter === 'india-unknown' && basedIn(c.location) !== 'abroad')) &&
    (!q || [c.full_name, c.role, c.company, c.email, c.phone, c.notes].join(' ').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => focusRank(accountFocus(a)) - focusRank(accountFocus(b)));

  // Group by company for scanning.
  const groups = rows.reduce<Record<string, Contact[]>>((acc, c) => { (acc[c.company] ??= []).push(c); return acc; }, {});

  const remove = async (c: Contact) => {
    if (!confirm(`Delete ${c.full_name}?`)) return;
    const { error: e } = await supabase.from('contacts').delete().eq('id', c.id);
    if (e) toast('Could not delete: ' + e.message); else { toast('Contact deleted'); reload(); }
  };

  const linkToOpportunity = (draftCompany: string) =>
    opps.data?.find(o => o.company.toLowerCase() === draftCompany.trim().toLowerCase())?.id ?? null;

  const exportCsv = () => downloadCsv(`contacts-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Company', 'Account priority', 'Source', 'Name', 'Title', 'Buying role', 'LinkedIn profile', 'Based in', 'Email', 'Phone', 'How we found them', 'Notes', 'Contact ID'],
    rows.map(c => [c.company, accountFocus(c), contactSourceOf(c), c.full_name, c.role, roleLabel(c), c.linkedin_url, c.location ?? '', c.email, c.phone, c.source, c.notes, c.id]));

  const pickedRows = rows.filter(c => picked.has(c.id));
  const allPicked = rows.length > 0 && rows.every(c => picked.has(c.id));
  const toCampaign = async () => {
    const r = await startCampaign(pickedRows);
    if (r.error) return toast('Could not start: ' + r.error);
    toast(`${r.added} added to the email campaign${r.skipped ? ` · ${r.skipped} skipped (no email, do not contact, or already in it)` : ''}. Open “Email campaign” to write the first emails.`);
    setPicked(new Set()); reload();
  };
  const exportPicked = () => downloadCsv(`contacts-selected-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Company', 'Name', 'Title', 'Buying role', 'Stage', 'LinkedIn profile', 'Email', 'Phone', 'Notes', 'Contact ID'],
    pickedRows.map(c => [c.company, c.full_name, c.role, roleLabel(c), stageOf(c), c.linkedin_url, c.email, c.phone, c.notes, c.id]));

  const missingTable = error && error.includes('contacts');

  return (
    <>
      <PageHeader eyebrow="Pipeline" title={<>Contacts <span className="ml-1 rounded-full bg-brand-50 px-2.5 py-0.5 align-middle text-sm font-bold text-brand-600">{(data ?? []).length}</span></>}
        sub={data ? `${new Set(data.map(c => c.company.toLowerCase())).size} companies · ${data.filter(c => c.email).length} with email · ${data.filter(c => c.phone).length} with phone · ${data.filter(c => c.linkedin_url).length} with LinkedIn · ${data.filter(c => c.agency_sent_at).length} sent to the agency` : 'People at target accounts.'}
        actions={<>
          <button className="btn-primary" onClick={() => setAdding(true)}><UserPlus className="h-3.5 w-3.5" /> Add contact</button>
          <button className="btn" onClick={() => setBulk(true)}><Upload className="h-3.5 w-3.5" /> Bulk upload</button>
          <button className="btn" onClick={() => setAgencyOut(true)} disabled={!rows.length}><Send className="h-3.5 w-3.5" /> Download for agency</button>
          <button className="btn" onClick={() => setAgency(true)}><FileInput className="h-3.5 w-3.5" /> Import agency data</button>
          <button className="btn" onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> Export CSV</button>
        </>} />

      {data && (
        <div className="mb-3">
          <FocusSourceCards counts={countBy(data, accountFocus, contactSourceOf)} activeFocus={focusFilter} activeSource={sourceFilter}
            onFocus={setFocusFilter} onSource={setSourceFilter} sourceMeaning={CONTACT_SOURCE_MEANING} />
          <p className="mt-1 text-[11px] text-gray-500">Priority cards count contacts at accounts with that priority (from the account score on the Scoring tab). Source cards count how each contact was found.</p>
        </div>
      )}
      <div className="card mb-3 flex flex-wrap gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input className="field pl-8" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, role, email, notes…" />
        </div>
        <select className="field w-auto" value={company} onChange={e => setCompany(e.target.value)} aria-label="Company">
          <option value="">All companies</option>
          {companies.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="field w-auto" value={stage} onChange={e => setStage(e.target.value)} aria-label="Stage">
          <option value="">All stages</option>
          {CONTACT_STAGES.map(st => <option key={st.title}>{st.title}</option>)}
        </select>
        <select className="field w-auto" value={emailFilter} onChange={e => setEmailFilter(e.target.value)} aria-label="Email address">
          <option value="">Any email</option><option value="with">Has an email address</option><option value="without">No email address yet</option>
        </select>
        <select className="field w-auto" value={focusFilter} onChange={e => setFocusFilter(e.target.value)} aria-label="Account priority">
          <option value="">All priorities</option>
          {FOCUS.map(f => <option key={f.value} value={f.value}>{f.icon} {f.value}</option>)}
          <option value=":any">Top priority or Must watch</option>
        </select>
        <select className="field w-auto" value={sourceFilter} onChange={e => setSourceFilter(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {SOURCES.map(x => <option key={x.value} value={x.value}>{x.value}</option>)}
        </select>
        <select className="field w-auto" value={roleFilter} onChange={e => setRoleFilter(e.target.value)} aria-label="Buying role">
          <option value="">All buying roles</option>
          {pb.roles.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
          <option value=":none">Role not set</option>
        </select>
        <select className="field w-auto" value={basedFilter} onChange={e => setBasedFilter(e.target.value)} aria-label="Based in">
          <option value="">Based anywhere</option><option value="india">Based in India</option><option value="india-unknown">India or not known</option><option value="abroad">Based outside India</option><option value="unknown">Location not known</option>
        </select>
        <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Layout">
          {(['board', 'table', 'list'] as const).map(l => (
            <button key={l} onClick={() => setLayout(l)} aria-pressed={layout === l}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${layout === l ? 'bg-brand-50 text-brand-600' : 'text-gray-500 hover:text-gray-800'}`}>
              {l === 'board' ? <Columns3 className="h-3.5 w-3.5" /> : l === 'table' ? <Table2 className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />} {l === 'board' ? 'Board' : l === 'table' ? 'Table' : 'By company'}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5 font-semibold text-gray-600">
          <input type="checkbox" className="accent-brand-500" checked={allPicked} disabled={!rows.length} aria-label="Select all shown"
            onChange={e => setPicked(p => { const n = new Set(p); rows.forEach(c => (e.target.checked ? n.add(c.id) : n.delete(c.id))); return n; })} />
          Select all shown ({rows.length})
        </label>
        {pickedRows.length > 0 && (
          <div className="flex flex-1 flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/60 p-2">
            <ListChecks className="h-4 w-4 text-brand-600" /><b>{pickedRows.length} selected</b>
            <span className="text-gray-600">· {pickedRows.filter(c => c.email).length} with email</span>
            <button className="btn-primary" onClick={toCampaign}><Mail className="h-3.5 w-3.5" /> Start email campaign</button>
            <button className="btn" onClick={exportPicked}><Download className="h-3.5 w-3.5" /> Export selected</button>
            <button className="btn ml-auto" onClick={() => setPicked(new Set())}><X className="h-3.5 w-3.5" /> Clear</button>
          </div>
        )}
      </div>

      {missingTable
        ? <ErrorNote message="Contacts are not set up yet: run supabase/migrations/002_contacts.sql in the Supabase SQL editor." />
        : error && <ErrorNote message={error} />}

      {loading ? <Spinner /> : rows.length === 0 ? (
        <div className="card">
          <Empty>
            {data?.length ? 'No contacts match.' : 'No contacts yet.'}
            <div className="mt-3"><button className="btn-primary" onClick={() => setAdding(true)}><UserPlus className="h-3.5 w-3.5" /> Add the first contact</button></div>
          </Empty>
        </div>
      ) : layout === 'board' ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1300px] grid-cols-6 gap-3">
            {CONTACT_STAGES.map(col => {
              const items = rows.filter(c => stageOf(c) === col.title).sort((a, b) => a.company.localeCompare(b.company) || whoTheyAre(a.role).rank - whoTheyAre(b.role).rank);
              return (
                <section key={col.title} className={`flex min-h-[200px] flex-col rounded-xl bg-[#eef2f8] p-2 ${dragId ? 'outline-dashed outline-1 outline-gray-300' : ''}`} aria-label={`${col.title} column`}
                  onDragOver={e => e.preventDefault()}
                  onDrop={async e => {
                    e.preventDefault(); setDragId(null);
                    const c = rows.find(x => x.id === e.dataTransfer.getData('text/plain'));
                    if (!c || stageOf(c) === col.title) return;
                    const { error: er } = await supabase.from('contacts').update({ stage: col.title, ...(col.title === 'Not interested' ? { campaign_status: c.campaign_status === 'active' ? 'stopped' : c.campaign_status } : {}) }).eq('id', c.id);
                    if (er) toast(/stage/.test(er.message) ? 'Run supabase/migrations/012_scoring_stages_campaigns.sql in Supabase first' : 'Could not move: ' + er.message);
                    else { toast(`${c.full_name} moved to ${col.title}`); reload(); }
                  }}>
                  <h3 className="flex items-center gap-2 px-1.5 pt-1 text-xs font-bold text-gray-700" title={col.hint}>
                    <span className={`h-2 w-2 rounded-full ${col.dot}`} /> {col.title}
                    <span className="ml-auto rounded-full bg-white px-1.5 text-[10px] font-semibold text-gray-500">{items.length}</span>
                  </h3>
                  <p className="px-1.5 pb-2 text-[10px] text-gray-500">{col.hint}</p>
                  <div className="flex-1 space-y-2">
                    {items.map(c => (
                      <article key={c.id} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', c.id); setDragId(c.id); }} onDragEnd={() => setDragId(null)}
                        className={`cursor-pointer rounded-lg border border-line bg-white p-2.5 text-xs shadow-[0_1px_2px_rgb(15_23_42/0.05)] hover:border-brand-500 ${dragId === c.id ? 'opacity-50' : ''}`} onClick={() => setEditing(c)}
                        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setEditing(c)} tabIndex={0}>
                        <div className="flex items-start justify-between gap-1">
                          <span className="flex items-start gap-1.5">
                            <input type="checkbox" className="mt-0.5 accent-brand-500" checked={picked.has(c.id)} onClick={e => e.stopPropagation()} onChange={() => togglePick(c.id)} aria-label={`Select ${c.full_name}`} />
                            <span className="font-bold text-gray-900">{c.full_name}</span>
                          </span>
                          <span className="flex gap-1">
                            {c.campaign_status === 'active' && <span className="rounded bg-brand-50 px-1 text-[9px] font-semibold text-brand-600">campaign</span>}
                            {c.agency_sent_at && <span className="rounded bg-gray-100 px-1 text-[9px] font-semibold text-gray-500">sent</span>}
                          </span>
                        </div>
                        <div className="text-gray-600">{c.role || 'Title not known'}</div>
                        <div className="mt-0.5 font-semibold text-brand-600">{c.company}</div>
                        <div className="mt-1 flex flex-wrap gap-1"><FocusTag v={accountFocus(c)} /><SourceTag c={c} /></div>
                        <div className="mt-1"><RoleBadge contact={c} /></div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                          <span className={c.email ? 'text-teal-700' : 'text-gray-400'}>{c.email ? '✓ email' : 'no email'}</span>
                          <span className={c.phone ? 'text-teal-700' : 'text-gray-400'}>{c.phone ? '✓ phone' : 'no phone'}</span>
                          {c.linkedin_url
                            ? <a href={c.linkedin_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="font-semibold text-[#0a66c2] hover:underline">LinkedIn</a>
                            : <a href={linkedInSearchUrl(c.full_name, c.company)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="text-[#0a66c2] hover:underline" title="Opens a LinkedIn people search in your own LinkedIn">Find on LinkedIn</a>}
                          {c.location && <span className="text-gray-500">· {c.location}</span>}
                          {c.do_not_contact && <span className="font-semibold text-red-600">do not contact</span>}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : layout === 'table' ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[1250px] text-xs">
            <thead><tr>
              <th className="th w-8"></th><th className="th">Name</th><th className="th">Job title</th><th className="th">Company</th><th className="th">Based in</th><th className="th">Account priority</th><th className="th">Source</th><th className="th">Stage</th>
              <th className="th">Email</th><th className="th">Phone</th><th className="th">LinkedIn</th><th className="th">Campaign</th><th className="th w-10"></th>
            </tr></thead>
            <tbody>
              {rows.map(c => (
                <tr key={c.id} className={picked.has(c.id) ? 'bg-brand-50/40' : ''}>
                  <td className="td"><input type="checkbox" className="accent-brand-500" checked={picked.has(c.id)} onChange={() => togglePick(c.id)} aria-label={`Select ${c.full_name}`} /></td>
                  <td className="td font-semibold">{c.full_name}{c.do_not_contact && <div className="text-[10px] font-semibold text-red-600">do not contact</div>}</td>
                  <td className="td">{c.role || '—'}<div className="mt-0.5"><RoleBadge contact={c} /></div></td>
                  <td className="td font-semibold text-brand-600">{c.company}</td>
                  <td className="td whitespace-nowrap">{c.location || <span className="text-gray-400">—</span>}</td>
                  <td className="td"><FocusTag v={accountFocus(c)} /></td>
                  <td className="td"><SourceTag c={c} /></td>
                  <td className="td whitespace-nowrap">{stageOf(c)}</td>
                  <td className="td">{c.email ? <a className="hover:text-brand-600" href={`mailto:${c.email}`}>{c.email}</a> : <span className="text-gray-400">—</span>}</td>
                  <td className="td whitespace-nowrap">{c.phone || <span className="text-gray-400">—</span>}</td>
                  <td className="td whitespace-nowrap">{c.linkedin_url ? <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="font-semibold text-[#0a66c2] hover:underline">Profile</a> : <a href={linkedInSearchUrl(c.full_name, c.company)} target="_blank" rel="noreferrer" className="text-[#0a66c2] hover:underline" title="Opens a LinkedIn people search in your own LinkedIn; paste the profile link into the contact when you find them">Find</a>}</td>
                  <td className="td whitespace-nowrap text-[11px]">{c.campaign_status === 'active' ? `Email ${(c.campaign_step || 0) + 1} of 5 next` : c.campaign_status ? c.campaign_status : '—'}</td>
                  <td className="td"><button className="rounded p-1 text-gray-400 hover:text-brand-600" aria-label={`Edit ${c.full_name}`} onClick={() => setEditing(c)}><Pencil className="h-3.5 w-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          {Object.entries(groups).map(([name, list]) => (
            <section key={name}>
              <h2 className="mb-2 flex items-baseline gap-2 text-sm font-bold">{name}<span className="text-xs font-normal text-gray-500">{list.length}</span></h2>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {list.map(c => <ContactCard key={c.id} contact={c} onEdit={() => setEditing(c)} onDelete={() => remove(c)}
                  onToggleDoNotContact={async () => {
                    const { error: e } = await supabase.from('contacts').update({ do_not_contact: !c.do_not_contact }).eq('id', c.id);
                    if (e) toast(e.message.includes('do_not_contact') ? 'Run migration 005 in Supabase first' : 'Could not save: ' + e.message);
                    else { toast(c.do_not_contact ? 'Contact allowed again' : 'Marked as do not contact'); reload(); }
                  }} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      {(adding || editing) && (
        <Dialog title={editing ? `Edit ${editing.full_name}` : 'Add contact'} wide onClose={() => { setAdding(false); setEditing(null); }}>
          <ContactForm
            initial={editing ?? emptyContact(company)}
            contactId={editing?.id}
            companies={companies}
            onCancel={() => { setAdding(false); setEditing(null); }}
            onSaved={async c => {
              // Link new contacts to an open opportunity at the same company.
              if (!editing && !c.opportunity_id) {
                const oppId = linkToOpportunity(c.company);
                if (oppId) await supabase.from('contacts').update({ opportunity_id: oppId }).eq('id', c.id);
              }
              toast(editing ? 'Contact saved' : `${c.full_name} added`);
              setAdding(false); setEditing(null); reload();
            }}
          />
        </Dialog>
      )}
      {bulk && (
        <BulkImportDialog existing={data ?? []} opportunities={opps.data ?? []}
          onClose={() => setBulk(false)} onImported={() => { setBulk(false); reload(); }} />
      )}
      {agencyOut && <AgencyExportDialog contacts={rows} company="" filtered={rows.length < (data ?? []).length} onClose={() => setAgencyOut(false)} />}
      {agency && (
        <BulkImportDialog agency existing={data ?? []} opportunities={opps.data ?? []}
          onClose={() => setAgency(false)} onImported={() => { setAgency(false); reload(); }} />
      )}
    </>
  );
}
