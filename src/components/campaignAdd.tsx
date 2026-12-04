import { useEffect, useMemo, useState } from 'react';
import { Mail } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { whoTheyAre } from '../lib/icp';
import type { Contact, Opportunity } from '../lib/types';
import { Dialog } from './overlay';
import { ErrorNote, Spinner, useToast } from './ui';

/** Puts the given contacts into the email campaign (first email due today). Skips people without an email,
 *  marked do-not-contact, or already in the campaign. */
export async function startCampaign(contacts: Contact[]): Promise<{ added: number; skipped: number; error?: string }> {
  const ok = contacts.filter(c => c.email && !c.do_not_contact && c.campaign_status !== 'active');
  if (!ok.length) return { added: 0, skipped: contacts.length };
  const { error } = await supabase.from('contacts').update({ campaign_status: 'active', campaign_step: 0, campaign_next_due: new Date().toISOString().slice(0, 10), campaign_added_at: new Date().toISOString(), campaign_draft: null }).in('id', ok.map(c => c.id));
  if (error) return { added: 0, skipped: contacts.length, error: /campaign_/.test(error.message) ? 'Run supabase/migrations/012_scoring_stages_campaigns.sql in Supabase first' : error.message };
  return { added: ok.length, skipped: contacts.length - ok.length };
}

/** Logs campaign activity for the weekly report (ignored if the log table is not set up yet). */
export async function logCampaign(rows: { contact_id: string; event: 'sent' | 'replied'; step: number }[]) {
  if (rows.length) await supabase.from('campaign_events').insert(rows);
}

/** Mark people at the ticked pipeline accounts for the email campaign (first email + 4 follow-ups). */
export function AddToCampaignDialog({ opps, onClose, onDone }: { opps: Opportunity[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const ids = opps.map(o => o.id);
  const people = useQuery<Contact[]>(() => supabase.from('contacts').select('*').in('opportunity_id', ids).limit(3000), [ids.join(',')]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => (people.data ?? []).filter(c => !c.do_not_contact).sort((a, b) => a.company.localeCompare(b.company) || whoTheyAre(a.role).rank - whoTheyAre(b.role).rank), [people.data]);
  // Ticked to start: people with an email who are buyers or champions and not already in the campaign.
  useEffect(() => {
    setPicked(new Set(list.filter(c => c.email && !c.campaign_status && whoTheyAre(c.role).rank <= 7).map(c => c.id)));
  }, [list]);
  const toggle = (id: string) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const add = async () => {
    setBusy(true);
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await supabase.from('contacts').update({ campaign_status: 'active', campaign_step: 0, campaign_next_due: today, campaign_added_at: new Date().toISOString(), campaign_draft: null }).in('id', [...picked]);
    setBusy(false);
    if (error) return toast(/campaign_/.test(error.message) ? 'Run supabase/migrations/012_scoring_stages_campaigns.sql in Supabase first' : 'Could not add: ' + error.message);
    toast(`${picked.size} people added to the email campaign. Open "Email campaign" to write the first emails.`);
    onDone();
  };
  const noEmail = list.filter(c => !c.email).length;

  return (
    <Dialog title={`Add to email campaign · ${opps.length} account${opps.length === 1 ? '' : 's'}`} onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-gray-600">Each person gets a first email and up to 4 follow-ups (day 0, 3, 7, 14 and 21), written for their company and role. Pick 1–3 people per account; people with an email who are buyers or champions are ticked to start.</p>
        {people.error && <ErrorNote message={people.error} />}
        {people.loading ? <Spinner /> : list.length === 0 ? <p className="text-xs text-gray-500">No contacts on these accounts yet.</p> : (
          <div className="max-h-80 overflow-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <tbody>
                {list.map((c, i) => (
                  <tr key={c.id} className={`border-t border-line ${i === 0 || list[i - 1].company !== c.company ? 'border-t-2' : ''}`}>
                    <td className="w-8 px-2 py-1.5"><input type="checkbox" className="accent-brand-500" checked={picked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Add ${c.full_name}`} /></td>
                    <td className="px-2 py-1.5 font-semibold text-brand-600">{i === 0 || list[i - 1].company !== c.company ? c.company : ''}</td>
                    <td className="px-2 py-1.5 font-semibold">{c.full_name}</td>
                    <td className="px-2 py-1.5">{c.role}<div className="text-[10px] text-gray-500">{whoTheyAre(c.role).label}</div></td>
                    <td className="px-2 py-1.5">{c.email || <span className="text-red-600">no email</span>}</td>
                    <td className="px-2 py-1.5 text-[10px] text-gray-500">{c.campaign_status ? `in campaign (${c.campaign_status})` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {noEmail > 0 && <p className="text-[11px] text-amber-700">{noEmail} people have no email yet. Get them from the agency first (Export for agency), or add them now and write once the email is in.</p>}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!picked.size || busy} onClick={add}><Mail className="h-3.5 w-3.5" /> Add {picked.size} to the campaign</button>
        </div>
      </div>
    </Dialog>
  );
}
