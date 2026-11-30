import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv, formatDate } from '../lib/format';
import { icpMatch, whoTheyAre } from '../lib/icp';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import type { Contact, Opportunity } from '../lib/types';
import { Dialog } from './overlay';
import { Spinner, useToast } from './ui';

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
type Row = { company: string; rank: number; cells: string[]; oppId: string; news?: { name: string; title: string; linkedin: string; source: string } };

/**
 * The pipeline (or the ticked accounts) for an agency: one row per person, saved contacts and people
 * named in the news, most important first. People already sent are left out; everyone exported is
 * saved as a contact and marked as sent, so the next export only has new people.
 */
export function PipelineAgencyExportDialog({ opps, picked, onClose, onExported }: { opps: Opportunity[]; picked: boolean; onClose: () => void; onExported: () => void }) {
  const toast = useToast();
  const [includeClosed, setIncludeClosed] = useState(picked);
  const [includeNews, setIncludeNews] = useState(true);
  const [includeSent, setIncludeSent] = useState(false);
  const [missingOnly, setMissingOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const contacts = useQuery<Contact[]>(() => supabase.from('contacts').select('*').limit(5000), []);
  const news = useQuery<{ company: string | null; people: { name: string; title: string; linkedin?: string }[] | null; publisher: string; published_at: string | null }[]>(() =>
    supabase.from('signals').select('company, people, publisher, published_at').not('people', 'is', null).not('company', 'is', null)
      .order('published_at', { ascending: false, nullsFirst: false }).limit(5000), []);

  const accounts = opps.filter(o => includeClosed || o.stage !== 'Closed');
  const rows: Row[] = [];
  let alreadySent = 0;
  for (const o of accounts) {
    const key = o.company.toLowerCase();
    const people = (contacts.data ?? []).filter(c => !c.do_not_contact && (c.opportunity_id === o.id || c.company.toLowerCase() === key));
    const known = new Set(people.map(c => norm(c.full_name)));
    for (const c of people) {
      if (c.agency_sent_at && !includeSent) { alreadySent++; continue; }
      if (missingOnly && c.email && c.phone) continue;
      const w = whoTheyAre(c.role);
      rows.push({ company: o.company, rank: w.rank, oppId: o.id, cells: [o.company, c.full_name, c.role, w.label, c.linkedin_url, c.linkedin_url ? '' : liSearch(`${c.full_name} ${o.company}`), c.email, c.phone, c.source ? `Saved contact (${c.source})` : 'Saved contact', o.stage, '', c.id] });
    }
    if (includeNews) {
      for (const s of news.data ?? []) {
        if ((s.company ?? '').toLowerCase() !== key) continue;
        for (const p of s.people ?? []) {
          const k = norm(p.name);
          if (!k || known.has(k)) continue;
          known.add(k);
          const w = whoTheyAre(p.title);
          const where = `Named in the news (${s.publisher || 'article'}, ${formatDate(s.published_at)})`;
          rows.push({ company: o.company, rank: w.rank, oppId: o.id, news: { name: p.name, title: p.title, linkedin: p.linkedin ?? '', source: where },
            cells: [o.company, p.name, p.title, w.label, p.linkedin ?? '', p.linkedin ? '' : liSearch(`${p.name} ${o.company}`), '', '', where, o.stage, '', ''] });
        }
      }
    }
  }
  rows.sort((a, b) => a.company.localeCompare(b.company) || a.rank - b.rank);

  const download = async () => {
    setBusy(true);
    // People from the news become contacts, so the agency's file comes back with a Contact ID for everyone.
    for (const r of rows.filter(x => x.news)) {
      const { data: c } = await supabase.from('contacts').insert({ company: r.company, opportunity_id: r.oppId, full_name: r.news!.name, role: r.news!.title, linkedin_url: r.news!.linkedin, source: r.news!.source }).select('id').single();
      if (c) r.cells[11] = c.id;
    }
    const ids = rows.map(r => r.cells[11]).filter(Boolean);
    const now = new Date().toISOString();
    let markError = '';
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('contacts').update({ agency_sent_at: now }).in('id', ids.slice(i, i + 200));
      if (error) { markError = error.message; break; }
    }
    downloadCsv(`pipeline-for-agency-${now.slice(0, 10)}.csv`, HEADER, rows.map(r => r.cells));
    setBusy(false);
    toast(markError && /agency_sent_at/.test(markError)
      ? 'Downloaded. To leave these people out next time, run supabase/migrations/008_agency_sent.sql in Supabase.'
      : `Downloaded ${rows.length} people. They are marked as sent and left out of the next export.`);
    onExported(); onClose();
  };
  const loading = contacts.loading || news.loading;
  const withCompany = new Set(rows.map(r => r.company)).size;

  return (
    <Dialog title={picked ? 'Export the selected accounts for your agency' : 'Export the pipeline for your agency'} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">One spreadsheet (CSV, opens in Excel): the people at {picked ? <b>the {opps.length} accounts you ticked</b> : 'every pipeline account'}, with title, who they are for us, and LinkedIn profile or search link. The agency fills in email and phone.</p>
        {loading ? <Spinner /> : (
          <p className="rounded-lg bg-brand-50/60 p-2.5 text-xs"><b>{rows.length}</b> people at <b>{withCompany}</b> of {accounts.length} accounts.{alreadySent > 0 && !includeSent ? <> <b>{alreadySent}</b> already sent to the agency are left out.</> : null}</p>
        )}
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeNews} onChange={e => setIncludeNews(e.target.checked)} /><span>Include people named in the news</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Only people missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeSent} onChange={e => setIncludeSent(e.target.checked)} /><span>Send again people already sent to the agency</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeClosed} onChange={e => setIncludeClosed(e.target.checked)} /><span>Include closed opportunities</span></label>
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          Everyone in the file is marked <b>sent</b> (shown next to their name in the pipeline), so the next export only has new people.
          <div className="mt-1"><b>When it comes back:</b> upload it with <b>Contacts › Bulk upload</b>; missing emails and phones are filled in, nothing saved is overwritten.</div>
          <div className="mt-1">Have a data-processing agreement with the agency and ask how they source contact details.</div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!rows.length || loading || busy} onClick={download}><Download className="h-3.5 w-3.5" /> {busy ? 'Preparing…' : `Download ${rows.length} people`}</button>
        </div>
      </div>
    </Dialog>
  );
}
