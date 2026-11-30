import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv } from '../lib/format';
import { ICP_SLOTS, icpMatch } from '../lib/icp';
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
    downloadCsv(`contacts-for-agency-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Contact ID', 'Company', 'Full name', 'Title', 'ICP role', 'LinkedIn URL', 'Email', 'Phone', 'Agency notes'],
      rows.map(c => { const m = icpMatch(c.role); return [c.id, c.company, c.full_name, c.role, m.fit === 'full' ? m.role : m.fit === 'partial' ? 'Partial fit' : '', c.linkedin_url, c.email, c.phone, '']; }));
    onClose();
  };

  return (
    <Dialog title="Export for your agency" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">A spreadsheet (CSV, opens in Excel) with each person’s name, title, ICP role and LinkedIn link, and empty Email and Phone columns for the agency to fill in.</p>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Only people missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={icpOnly} onChange={e => setIcpOnly(e.target.checked)} /><span>Only ICP matches (full or partial fit)</span></label>
        <p className="text-xs">{company ? <>Company: <b>{company}</b> · </> : null}<b>{rows.length}</b> people, {withLinkedIn} with a LinkedIn link. People marked “do not contact” are left out.</p>
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          <b>When it comes back:</b> ask the agency to keep the <b>Contact ID</b> column and fill in Email and Phone. Upload it with <b>Bulk upload</b>: details are added to the same people, and nothing already saved is overwritten.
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

/**
 * The whole pipeline for an agency: one row per known person (with what is missing),
 * plus one row per ICP role still unfilled at each account, for the agency to find.
 */
export function PipelineAgencyExportDialog({ opps, onClose }: { opps: Opportunity[]; onClose: () => void }) {
  const [includeClosed, setIncludeClosed] = useState(false);
  const [missingOnly, setMissingOnly] = useState(true);
  const [rolesToFind, setRolesToFind] = useState(true);
  const contacts = useQuery<Contact[]>(() => supabase.from('contacts').select('*').limit(5000), []);

  const accounts = opps.filter(o => includeClosed || o.stage !== 'Closed');
  const rows: (string | null)[][] = [];
  for (const o of accounts) {
    const people = (contacts.data ?? []).filter(c => !c.do_not_contact && (c.opportunity_id === o.id || c.company.toLowerCase() === o.company.toLowerCase()));
    const base = [o.id, o.company, o.company_domain ?? '', o.stage, o.priority];
    for (const c of people) {
      if (missingOnly && c.email && c.phone) continue;
      const m = icpMatch(c.role);
      rows.push([...base, m.fit === 'full' ? m.role : m.fit === 'partial' ? 'Partial fit' : m.fit === 'not' ? 'Not ICP' : '', c.id, c.full_name, c.role, c.linkedin_url, c.email, c.phone, '']);
    }
    if (rolesToFind) {
      const filled = new Set(people.map(c => icpMatch(c.role)).filter(m => m.fit !== 'not').map(m => m.slot));
      for (const s of ICP_SLOTS) if (!filled.has(s.slot)) rows.push([...base, `To find: ${s.role} (${s.who})`, '', '', '', '', '', '', '']);
    }
  }

  const download = () => {
    downloadCsv(`pipeline-for-agency-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Opportunity ID', 'Company', 'Company website', 'Stage', 'Priority', 'ICP role', 'Contact ID', 'Full name', 'Title', 'LinkedIn URL', 'Email', 'Phone', 'Agency notes'], rows);
    onClose();
  };
  const known = rows.filter(r => r[6]).length;

  return (
    <Dialog title="Export the pipeline for your agency" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">One spreadsheet (CSV, opens in Excel) covering every account in the pipeline: the people you already have, with their LinkedIn links, and a row for each ICP role still to find. The agency fills in names, titles, LinkedIn, email and phone.</p>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={rolesToFind} onChange={e => setRolesToFind(e.target.checked)} /><span>Add a row for each ICP role still to find at each account</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /><span>Only people missing an email or phone</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={includeClosed} onChange={e => setIncludeClosed(e.target.checked)} /><span>Include closed opportunities</span></label>
        {contacts.loading ? <Spinner /> : (
          <p className="text-xs"><b>{accounts.length}</b> accounts · <b>{known}</b> known people · <b>{rows.length - known}</b> roles to find. People marked “do not contact” are left out.</p>
        )}
        <div className="rounded-lg bg-[#f4f7fb] p-3 text-[11px] text-gray-600">
          <b>When it comes back:</b> upload it with <b>Contacts › Bulk upload</b>. Rows with a Contact ID fill in that person’s missing details; new names the agency adds become new contacts on that account. Nothing already saved is overwritten.
          <div className="mt-1">Sharing personal details with an agency makes them your data processor: have a data-processing agreement with them and ask how they source contact details.</div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!rows.length || contacts.loading} onClick={download}><Download className="h-3.5 w-3.5" /> Download {rows.length} rows</button>
        </div>
      </div>
    </Dialog>
  );
}
