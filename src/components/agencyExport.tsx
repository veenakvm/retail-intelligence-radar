import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv } from '../lib/format';
import { icpMatch } from '../lib/icp';
import type { Contact } from '../lib/types';
import { Dialog } from './overlay';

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
