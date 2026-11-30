import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv, formatDate } from '../lib/format';
import { ICP_SLOTS, icpMatch, whoTheyAre } from '../lib/icp';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import type { Contact, Opportunity } from '../lib/types';
import { Dialog } from './overlay';
import { Spinner } from './ui';

/** A file to send to a research agency: who we want, with their LinkedIn link; the agency fills in email and phone. */
export function AgencyExportDialog({ contacts, company, onClose }: { contacts: Contact[]; company: string; onClose: () => void }) {
  const [missingOnly, setMissingOnly] = useState(true);
  const [icpOnly, setIcpOnly] = useState(true);
  const rows = contacts.filter(c =>
    (!company || c.company === company) &&
    !c.do_not_contact &&
    (!missingOnly || !c.email || !c.phone) &&
    (!icpOnly || ['full', 'partial'].includes(icpMatch(c.role).fit)));
  const withLinkedIn = rows.filter(c => c.linkedin_url).length;

  const download = () => {
    downloadCsv(`contacts-for-agency-${new Date().toISOString().slice(0, 10)}.csv`, HEADER,
      [...rows].sort((a, b) => a.company.localeCompare(b.company) || whoTheyAre(a.role).rank - whoTheyAre(b.role).rank)
        .map(c => [c.company, c.full_name, c.role, whoTheyAre(c.role).label, c.linkedin_url, c.linkedin_url ? '' : liSearch(`${c.full_name} ${c.company}`), c.email, c.phone, c.source ? `Saved contact (${c.source})` : 'Saved contact', '', '', c.id]));
    onClose();
  };

  return (
    <Dialog title="Export for your agency" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">A spreadsheet (CSV, opens in Excel) with each person’s company, name, title, who they are for us and their LinkedIn profile (or a LinkedIn search link), with Email and Phone for the agency to fill in.</p>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Only people missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={icpOnly} onChange={e => setIcpOnly(e.target.checked)} /><span>Only buyers, champions and possible fits</span></label>
        <p className="text-xs">{company ? <>Company: <b>{company}</b> · </> : null}<b>{rows.length}</b> people, {withLinkedIn} with a LinkedIn link. People marked “do not contact” are left out.</p>
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          <b>When it comes back:</b> ask the agency to keep the <b>Contact ID</b> column (the last one) and fill in Email and Phone. Upload it with <b>Bulk upload</b>: details are added to the same people, and nothing already saved is overwritten.
          <div className="mt-1">Sharing personal details with an agency makes them your data processor: have a data-processing agreement with them and ask how they source contact details.</div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!rows.length} onClick={download}><Download className="h-3.5 w-3.5" /> Download {rows.length} people</button>
        </div>
      </div>
    </Dialog>
  );
}

const HEADER = ['Company', 'Full name', 'Title', 'Who they are', 'LinkedIn profile', 'LinkedIn search (if no profile)', 'Email', 'Phone', 'Where we found them', 'Pipeline stage', 'Agency notes', 'Contact ID (keep for re-upload)'];
const liSearch = (q: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
type Row = { company: string; rank: number; cells: string[] };

/**
 * The whole pipeline for an agency: one row per person (saved contacts and people named in the news),
 * grouped by company, most important first, each with a LinkedIn profile or a LinkedIn search link.
 */
export function PipelineAgencyExportDialog({ opps, onClose }: { opps: Opportunity[]; onClose: () => void }) {
  const [includeClosed, setIncludeClosed] = useState(false);
  const [includeNews, setIncludeNews] = useState(true);
  const [missingOnly, setMissingOnly] = useState(false);
  const [rolesToFind, setRolesToFind] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const contacts = useQuery<Contact[]>(() => supabase.from('contacts').select('*').limit(5000), []);
  const news = useQuery<{ company: string | null; people: { name: string; title: string; linkedin?: string }[] | null; publisher: string; published_at: string | null }[]>(() =>
    supabase.from('signals').select('company, people, publisher, published_at').not('people', 'is', null).not('company', 'is', null)
      .order('published_at', { ascending: false, nullsFirst: false }).limit(5000), []);

  const accounts = opps.filter(o => includeClosed || o.stage !== 'Closed');
  const rows: Row[] = [];
  for (const o of accounts) {
    const key = o.company.toLowerCase();
    const people = (contacts.data ?? []).filter(c => !c.do_not_contact && (c.opportunity_id === o.id || c.company.toLowerCase() === key));
    const known = new Set(people.map(c => norm(c.full_name)));
    for (const c of people) {
      if (missingOnly && c.email && c.phone) continue;
      const w = whoTheyAre(c.role);
      rows.push({ company: o.company, rank: w.rank, cells: [o.company, c.full_name, c.role, w.label, c.linkedin_url, c.linkedin_url ? '' : liSearch(`${c.full_name} ${o.company}`), c.email, c.phone, c.source ? `Saved contact (${c.source})` : 'Saved contact', o.stage, '', c.id] });
    }
    if (includeNews) {
      for (const s of news.data ?? []) {
        if ((s.company ?? '').toLowerCase() !== key) continue;
        for (const p of s.people ?? []) {
          const k = norm(p.name);
          if (!k || known.has(k)) continue;
          known.add(k);
          const w = whoTheyAre(p.title);
          rows.push({ company: o.company, rank: w.rank, cells: [o.company, p.name, p.title, w.label, p.linkedin ?? '', p.linkedin ? '' : liSearch(`${p.name} ${o.company}`), '', '', `Named in the news (${s.publisher || 'article'}, ${formatDate(s.published_at)})${p.linkedin ? '; LinkedIn link found by web search, check it' : ''}`, o.stage, '', ''] });
        }
      }
    }
    if (rolesToFind) {
      const filled = new Set(people.map(c => icpMatch(c.role)).filter(m => m.fit === 'full').map(m => m.slot));
      for (const s of ICP_SLOTS) if (!filled.has(s.slot))
        rows.push({ company: o.company, rank: 20 + s.slot, cells: [o.company, '(to find)', s.who, `${s.role === 'Economic buyer' ? 'Decision maker' : s.role}: to find`, '', liSearch(`${s.search[0]} ${o.company}`), '', '', 'Not found yet', o.stage, '', ''] });
    }
  }
  rows.sort((a, b) => a.company.localeCompare(b.company) || a.rank - b.rank);
  const keyOf = (r: Row) => `${r.company}|${r.cells[1]}|${r.cells[2]}`;
  const chosen = rows.filter(r => !excluded.has(keyOf(r)));
  const toggleRow = (k: string) => setExcluded(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const toggleCompany = (company: string, on: boolean) => setExcluded(prev => { const n = new Set(prev); rows.filter(r => r.company === company).forEach(r => (on ? n.delete(keyOf(r)) : n.add(keyOf(r)))); return n; });

  const download = () => {
    downloadCsv(`pipeline-for-agency-${new Date().toISOString().slice(0, 10)}.csv`, HEADER, chosen.map(r => r.cells));
    onClose();
  };
  const loading = contacts.loading || news.loading;
  const named = rows.filter(r => r.cells[1] !== '(to find)').length;
  const withCompany = new Set(rows.filter(r => r.cells[1] !== '(to find)').map(r => r.company)).size;

  return (
    <Dialog title="Export the pipeline for your agency" onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">One spreadsheet (CSV, opens in Excel): every person we know at each pipeline account, with their title, who they are for us, and their LinkedIn profile or a LinkedIn search link. The agency fills in email and phone.</p>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeNews} onChange={e => setIncludeNews(e.target.checked)} /><span>Include people named in the news (not yet saved as contacts)</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Saved contacts: only those missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={rolesToFind} onChange={e => setRolesToFind(e.target.checked)} /><span>Add “to find” rows for key roles we have no one for yet</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeClosed} onChange={e => setIncludeClosed(e.target.checked)} /><span>Include closed opportunities</span></label>
        {loading ? <Spinner /> : (
          <p className="text-xs"><b>{named}</b> people at <b>{withCompany}</b> of {accounts.length} accounts{rolesToFind ? <>, plus <b>{rows.length - named}</b> roles to find</> : null}. People marked “do not contact” are left out.</p>
        )}
        {!loading && rows.length > 0 && (
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs">
              <b>Choose who goes to the agency</b> <span className="text-gray-500">({chosen.length} of {rows.length} ticked)</span>
              <button className="ml-auto text-brand-600 hover:underline" onClick={() => setExcluded(new Set())}>Tick all</button>
              <button className="text-brand-600 hover:underline" onClick={() => setExcluded(new Set(rows.map(keyOf)))}>Untick all</button>
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-xs">
                <tbody>
                  {[...new Set(rows.map(r => r.company))].map(company => {
                    const group = rows.filter(r => r.company === company);
                    const allOn = group.every(r => !excluded.has(keyOf(r)));
                    return [
                      <tr key={`h-${company}`} className="sticky top-0 bg-[#f4f7fb]">
                        <td className="w-8 px-2 py-1.5"><input type="checkbox" className="accent-brand-500" checked={allOn} onChange={e => toggleCompany(company, e.target.checked)} aria-label={`All people at ${company}`} /></td>
                        <td colSpan={3} className="px-2 py-1.5 font-bold">{company} <span className="font-normal text-gray-500">· {group.length}</span></td>
                      </tr>,
                      ...group.map(r => (
                        <tr key={keyOf(r)} className={`border-t border-line ${excluded.has(keyOf(r)) ? 'text-gray-400' : ''}`}>
                          <td className="px-2 py-1.5"><input type="checkbox" className="accent-brand-500" checked={!excluded.has(keyOf(r))} onChange={() => toggleRow(keyOf(r))} aria-label={`Include ${r.cells[1]}`} /></td>
                          <td className="px-2 py-1.5 font-semibold">{r.cells[1]}</td>
                          <td className="px-2 py-1.5">{r.cells[2]}<div className="text-[10px] text-gray-500">{r.cells[3]}</div></td>
                          <td className="px-2 py-1.5 text-[10px]">{r.cells[4] ? <a href={r.cells[4]} target="_blank" rel="noreferrer" className="font-semibold text-[#0a66c2] hover:underline">LinkedIn</a> : <span className="text-gray-400">no link</span>}</td>
                        </tr>
                      )),
                    ];
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          <b>Who they are:</b> Decision maker · Engineering buyer · QA buyer · Champion (best first contact) · Possible fit · Leadership (ask for an intro to the tech head) · Other contact (can introduce you).
          <div className="mt-1"><b>When it comes back:</b> upload it with <b>Contacts › Bulk upload</b>. Saved contacts (with a Contact ID) get their missing email and phone; new people become contacts on that account. Nothing already saved is overwritten.</div>
          <div className="mt-1">Sharing personal details with an agency makes them your data processor: have a data-processing agreement with them and ask how they source contact details.</div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!chosen.length || loading} onClick={download}><Download className="h-3.5 w-3.5" /> Download {chosen.length} people</button>
        </div>
      </div>
    </Dialog>
  );
}
