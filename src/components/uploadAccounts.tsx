import { useId, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTeam } from '../lib/data';
import { downloadCsv } from '../lib/format';
import { RETAIL_DIVISIONS } from '../lib/divisions';
import type { Opportunity } from '../lib/types';
import { readFile } from './bulkImport';
import { Dialog } from './overlay';
import { FOCUS } from '../lib/focus';
import { ErrorNote, useToast } from './ui';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const COLS = {
  company: ['company', 'company name', 'account', 'account name', 'client', 'client name', 'customer', 'organisation', 'organization'],
  website: ['website', 'company website', 'url', 'domain', 'web'],
  division: ['retail division', 'division', 'category', 'segment', 'industry'],
  client: ['existing client', 'client', 'account type', 'type'],
  owner: ['owner', 'owner email', 'account owner', 'assigned to'],
  notes: ['notes', 'note', 'comments', 'remarks', 'context'],
  focus: ['focus', 'sales focus', 'lead status', 'status'],
  followup: ['next follow up', 'next follow up date', 'follow up', 'follow up date'],
  close: ['expected close', 'expected close date', 'close date'],
} as const;
type Col = keyof typeof COLS;
/** A date cell from Excel or CSV (2027-01-15, 15/01/2027, 15-Jan-2027 or an Excel day number) as YYYY-MM-DD, else null. */
function toDate(v: string): string | null {
  if (!v) return null;
  if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).toISOString().slice(0, 10);
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}

/**
 * Upload accounts (for example existing clients from the CRM) into the pipeline. Each one is then looked up
 * like a news signal: revenue, size, HQ, GCC, division, QA hiring, fit score, and the key people.
 */
export function UploadAccountsDialog({ existing, onClose, onDone }: { existing: Opportunity[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const team = useTeam();
  const uid = useId();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState('');
  const [asClients, setAsClients] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const template = () => downloadCsv('accounts-upload-template.csv',
    ['Company name', 'Website', 'Retail division', 'Existing client', 'Owner email', 'Focus', 'Next follow-up', 'Expected close', 'Notes'],
    [['Example Retail Ltd', 'exampleretail.com', 'Fashion and apparel', 'Yes', 'name@algoshack.com', 'Hot lead', '2027-01-15', '2027-03-31', 'Delete this example row']]);

  const onFile = async (file?: File) => {
    setErr(''); setRows(null);
    if (!file) return;
    try {
      const t = await readFile(file);
      if (t.length < 2) return setErr('The file has no rows under the header row.');
      if (t.length > 2001) return setErr('Upload at most 2,000 accounts at a time.');
      setRows(t); setFileName(file.name);
    } catch (e) { setErr((e as Error).message || 'Could not read the file.'); }
  };

  const parsed = useMemo(() => {
    if (!rows) return [];
    const head = rows[0].map(h => norm(String(h)));
    const idx = Object.fromEntries((Object.keys(COLS) as Col[]).map(k => [k, head.findIndex(h => (COLS[k] as readonly string[]).includes(h))])) as Record<Col, number>;
    const get = (r: string[], k: Col) => (idx[k] >= 0 ? String(r[idx[k]] ?? '').trim() : '');
    const have = new Set(existing.filter(o => o.stage !== 'Closed').map(o => norm(o.company)));
    const seen = new Set<string>();
    return rows.slice(1).map((r, i) => {
      const company = get(r, 'company');
      const k = norm(company);
      const div = RETAIL_DIVISIONS.find(d => norm(d) === norm(get(r, 'division'))) ?? '';
      const clientCell = get(r, 'client').toLowerCase();
      const isClient = clientCell ? /^(y|yes|true|1|existing|existing client|client)$/.test(clientCell) : asClients;
      const ownerEmail = get(r, 'owner').toLowerCase();
      const owner = team.data?.find(m => m.email.toLowerCase() === ownerEmail)?.user_id ?? null;
      let status: 'new' | 'in-pipeline' | 'dup' | 'invalid' | 'example' = 'new';
      if (!company) status = 'invalid';
      else if (/^example retail/i.test(company)) status = 'example';
      else if (have.has(k)) status = 'in-pipeline';
      else if (seen.has(k)) status = 'dup';
      seen.add(k);
      const fv = norm(get(r, 'focus'));
      const focus = FOCUS.find(f => norm(f.value) === fv || (fv === 'must add' && f.value === 'Must add to pipeline') || (fv === 'hot' && f.value === 'Hot lead'))?.value ?? '';
      return { row: i + 2, company, website: get(r, 'website'), division: div, isClient, owner, notes: get(r, 'notes'), status,
        focus, followup: toDate(get(r, 'followup')), close: toDate(get(r, 'close')) };
    });
  }, [rows, existing, team.data, asClients]);
  const toAdd = parsed.filter(p => p.status === 'new');
  const count = (s: string) => parsed.filter(p => p.status === s).length;

  const upload = async () => {
    setBusy(true); setErr('');
    const records = toAdd.map(p => ({
      company: p.company, company_website: p.website, retail_division: p.division,
      account_type: p.isClient ? 'Existing client' : 'Prospect', owner_id: p.owner,
      trigger: p.isClient ? `Existing client${p.notes ? `: ${p.notes}` : ''}` : (p.notes || 'Uploaded account'),
      fit: '', priority: 'Medium', stage: 'Research', notes: p.notes,
      next_action: 'Review the account profile and key people, then plan outreach',
      source: 'Uploaded from CRM', focus: p.focus, next_followup_date: p.followup, expected_close_date: p.close,
    }));
    for (let i = 0; i < records.length; i += 200) {
      const { error } = await supabase.from('opportunities').insert(records.slice(i, i + 200));
      if (error) { setBusy(false); return setErr(/focus|_date|source/.test(error.message) ? 'Run supabase/migrations/019_focus_dates.sql in Supabase first.' : /account_type|retail_division|company_website/.test(error.message) ? 'Run supabase/migrations/011_account_profile.sql in Supabase first.' : error.message); }
    }
    // Look the new accounts up now (profile, score, key people) instead of waiting for the next daily run.
    const { error: e } = await supabase.rpc('radar_request_enrichment');
    setBusy(false);
    toast(`${records.length} account${records.length === 1 ? '' : 's'} added. ${e ? 'Their details are looked up at the next daily run.' : 'Looking up their details and key people now: allow 10–20 minutes.'}`);
    onDone();
  };

  return (
    <Dialog title="Upload accounts to the pipeline" onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <div className="rounded-xl border border-line bg-[#f8fafc] p-4">
          <p className="font-semibold">1 · Get the template</p>
          <p className="mt-1 text-xs text-gray-600">Only <b>Company name</b> is required. Website helps find the right company. Retail division, Existing client (Yes/No), Owner email, <b>Focus</b> (Must win, Hot lead, Must close or Must add to pipeline), <b>Next follow-up</b> and <b>Expected close</b> dates and Notes are optional. Uploaded accounts get the source “Uploaded from CRM”. A CRM export works if its headers are similar.</p>
          <button className="btn mt-2" onClick={template}><Download className="h-3.5 w-3.5" /> Download template (CSV, opens in Excel)</button>
        </div>
        <div className="rounded-xl border border-line p-4">
          <p className="font-semibold">2 · Choose your file</p>
          <label htmlFor={`${uid}-f`} className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-line p-5 text-xs text-gray-600 hover:border-brand-500">
            <FileSpreadsheet className="h-5 w-5 text-brand-500" />
            {fileName ? <span><b>{fileName}</b> · {parsed.length} rows · choose another</span> : <span>Click to choose an Excel (.xlsx) or CSV file</span>}
          </label>
          <input id={`${uid}-f`} type="file" accept=".csv,.xlsx" className="sr-only" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 accent-brand-500" checked={asClients} onChange={e => setAsClients(e.target.checked)} /><span>Mark accounts as <b>Existing client</b> when the file does not say</span></label>
        </div>
        {err && <ErrorNote message={err} />}
        {rows && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <p className="font-semibold">3 · Check and upload</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-700">{count('new')} new accounts</span>
              {count('in-pipeline') > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">{count('in-pipeline')} already in the pipeline (skipped)</span>}
              {count('dup') > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">{count('dup')} repeated in the file (skipped)</span>}
              {count('invalid') > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 font-semibold text-red-700">{count('invalid')} without a company name</span>}
            </div>
            <div className="max-h-56 overflow-auto rounded-lg border border-line">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#f4f7fb]"><tr><th className="th">Row</th><th className="th">Company</th><th className="th">Website</th><th className="th">Division</th><th className="th">Type</th><th className="th">Focus</th><th className="th">Follow-up</th><th className="th">Close</th><th className="th">Status</th></tr></thead>
                <tbody>{parsed.slice(0, 200).map(p => (
                  <tr key={p.row} className={p.status !== 'new' ? 'text-gray-400' : ''}>
                    <td className="td">{p.row}</td><td className="td font-semibold">{p.company}</td><td className="td">{p.website}</td><td className="td">{p.division}</td>
                    <td className="td">{p.isClient ? 'Existing client' : 'Prospect'}</td>
                    <td className="td">{p.focus}</td><td className="td">{p.followup}</td><td className="td">{p.close}</td>
                    <td className="td">{{ new: 'New', 'in-pipeline': 'Already in pipeline', dup: 'Repeated', invalid: 'No company', example: 'Template example' }[p.status]}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="text-[11px] text-gray-500">After upload, each account is looked up like a news signal: revenue, employees, headquarters, locations, GCC, retail division, QA hiring, a fit score with reason (which sets its priority), and the key people to contact.</p>
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn-primary" disabled={busy || !toAdd.length} onClick={upload}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload {toAdd.length} account{toAdd.length === 1 ? '' : 's'}</button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
