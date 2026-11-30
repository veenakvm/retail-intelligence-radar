import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv } from '../lib/format';
import { icpMatch, whoTheyAre } from '../lib/icp';
import { supabase } from '../lib/supabase';
import { useQuery, useTeam } from '../lib/data';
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
        .map(c => [c.company, c.full_name, c.role, whoTheyAre(c.role).label, c.linkedin_url || liSearch(`${c.full_name} ${c.company}`), c.email, c.phone]));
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
          <b>When it comes back:</b> ask the agency to keep the Company and Full name columns as they are and fill in Email and Phone. Upload it with <b>Bulk upload</b>: details are added to the same people, and nothing already saved is overwritten.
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

const HEADER = ['Company', 'Full name', 'Title', 'Who they are', 'LinkedIn', 'Email', 'Phone'];
const liSearch = (q: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
type Row = { company: string; rank: number; cells: string[]; contactId: string };

/**
 * The pipeline (or the ticked accounts) for an agency: the contacts shown on each account in the
 * pipeline, one row per person. People already sent are left out and everyone exported is marked
 * as sent, so the next export only has new people.
 */
export function PipelineAgencyExportDialog({ opps, picked, onClose, onExported }: { opps: Opportunity[]; picked: boolean; onClose: () => void; onExported: () => void }) {
  const toast = useToast();
  const team = useTeam();
  const [includeClosed, setIncludeClosed] = useState(picked);
  const [includeSent, setIncludeSent] = useState(false);
  const [missingOnly, setMissingOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const contacts = useQuery<Contact[]>(() => supabase.from('contacts').select('*').not('opportunity_id', 'is', null).limit(5000), []);
  const owner = (id: string | null) => { const m = team.data?.find(t => t.user_id === id); return m ? m.full_name || m.email : 'Unassigned'; };

  const accounts = opps.filter(o => includeClosed || o.stage !== 'Closed');
  const rows: Row[] = [];
  let alreadySent = 0;
  for (const o of accounts) {
    for (const c of (contacts.data ?? []).filter(x => x.opportunity_id === o.id && !x.do_not_contact)) {
      if (c.agency_sent_at && !includeSent) { alreadySent++; continue; }
      if (missingOnly && c.email && c.phone) continue;
      rows.push({ company: o.company, rank: whoTheyAre(c.role).rank, contactId: c.id, cells: [o.company, c.full_name, c.role, c.email, c.phone, owner(o.owner_id)] });
    }
  }
  rows.sort((a, b) => a.company.localeCompare(b.company) || a.rank - b.rank);

  const download = async () => {
    setBusy(true);
    const ids = rows.map(r => r.contactId);
    const now = new Date().toISOString();
    let markError = '';
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('contacts').update({ agency_sent_at: now }).in('id', ids.slice(i, i + 200));
      if (error) { markError = error.message; break; }
    }
    downloadCsv(`pipeline-for-agency-${now.slice(0, 10)}.csv`, ['Company name', 'Contact person', 'Job title', 'Email address', 'Phone number', 'Owner'], rows.map(r => r.cells));
    setBusy(false);
    toast(markError ? `Downloaded, but could not mark people as sent: ${markError}` : `Downloaded ${rows.length} people. They are marked as sent and left out of the next export.`);
    onExported(); onClose();
  };
  const loading = contacts.loading || team.loading;
  const withCompany = new Set(rows.map(r => r.company)).size;

  return (
    <Dialog title={picked ? 'Export the selected accounts for your agency' : 'Export the pipeline for your agency'} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">One spreadsheet (CSV, opens in Excel) with the contacts shown on {picked ? <b>the {opps.length} accounts you ticked</b> : 'every pipeline account'}. Columns: <b>Company name, Contact person, Job title, Email address, Phone number, Owner</b>. The agency fills in email and phone.</p>
        {loading ? <Spinner /> : (
          <p className="rounded-lg bg-brand-50/60 p-2.5 text-xs"><b>{rows.length}</b> people at <b>{withCompany}</b> of {accounts.length} accounts.{alreadySent > 0 && !includeSent ? <> <b>{alreadySent}</b> already sent to the agency are left out.</> : null}</p>
        )}
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Only people missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeSent} onChange={e => setIncludeSent(e.target.checked)} /><span>Send again people already sent to the agency</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeClosed} onChange={e => setIncludeClosed(e.target.checked)} /><span>Include closed opportunities</span></label>
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          Everyone in the file is marked <b>sent</b> (shown next to their name in the pipeline), so the next export only has new people.
          <div className="mt-1"><b>When it comes back:</b> use <b>Contacts › Import agency data</b>; missing emails and phones are filled in, nothing saved is overwritten. Ask the agency to keep Company name and Contact person exactly as sent.</div>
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
