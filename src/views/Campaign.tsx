import { useMemo, useState } from 'react';
import { Check, Copy, Download, Loader2, Mail, MessageSquareReply, Send, Sparkles, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { downloadCsv, formatDate } from '../lib/format';
import { EMAIL_PLAYBOOK, EMAIL_SEQUENCE } from '../lib/algoqa';
import { whoTheyAre } from '../lib/icp';
import type { Contact } from '../lib/types';
import { Empty, ErrorNote, PageHeader, Spinner, useToast } from '../components/ui';

type CampaignContact = Contact & {
  campaign_status: string; campaign_step: number; campaign_next_due: string | null; campaign_last_sent_at: string | null;
  campaign_draft: { subject: string; body: string; step: number } | null; stage?: string;
  opportunity: { id: string; company: string; signal_id: string | null } | null;
};
type Tab = 'due' | 'waiting' | 'replied' | 'finished';

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** The email campaign: first email + up to 4 follow-ups for contacts marked from the pipeline. */
export default function Campaign() {
  const toast = useToast();
  const list = useQuery<CampaignContact[]>(() =>
    supabase.from('contacts').select('*, opportunity:opportunities!contacts_opportunity_id_fkey(id, company, signal_id)').neq('campaign_status', '').order('campaign_next_due', { ascending: true, nullsFirst: false }).limit(2000), []);
  const [tab, setTab] = useState<Tab>('due');
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ subject: string; body: string; step: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showStrategy, setShowStrategy] = useState(false);
  const notSetUp = list.error && /campaign_|stage|schema cache/i.test(list.error);

  const rows = list.data ?? [];
  const groups = useMemo(() => ({
    due: rows.filter(c => c.campaign_status === 'active' && (!c.campaign_next_due || c.campaign_next_due <= today())),
    waiting: rows.filter(c => c.campaign_status === 'active' && c.campaign_next_due && c.campaign_next_due > today()),
    replied: rows.filter(c => c.campaign_status === 'replied'),
    finished: rows.filter(c => c.campaign_status === 'completed' || c.campaign_status === 'stopped'),
  }), [rows]);
  const shown = groups[tab];
  const sent = rows.reduce((t, c) => t + (c.campaign_step || 0), 0);

  const update = async (c: CampaignContact, patch: Record<string, unknown>, msg: string) => {
    const { error } = await supabase.from('contacts').update(patch).eq('id', c.id);
    if (error) toast('Could not save: ' + error.message); else { toast(msg); list.reload(); }
  };

  const write = async (c: CampaignContact) => {
    const step = (c.campaign_step || 0) + 1;
    if (c.campaign_draft?.step === step) { setOpen(c.id); setDraft(c.campaign_draft); return; }
    setBusy(c.id);
    const { data, error } = await supabase.functions.invoke('outreach', { body: { opportunity_id: c.opportunity_id, signal_id: c.opportunity?.signal_id, contact: { name: c.full_name, role: c.role }, sequence_step: step } });
    setBusy(null);
    let msg = error?.message;
    if (error) { try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* keep */ } return toast('Could not draft: ' + msg); }
    const email = (data as { email: { subject: string; body: string; step: number } }).email;
    setOpen(c.id); setDraft(email);
    await supabase.from('contacts').update({ campaign_draft: email }).eq('id', c.id);
  };

  const markSent = async (c: CampaignContact) => {
    const step = (c.campaign_step || 0) + 1;
    const next = EMAIL_SEQUENCE.find(s => s.step === step + 1);
    const cur = EMAIL_SEQUENCE.find(s => s.step === step)!;
    await update(c, {
      campaign_step: step, campaign_last_sent_at: new Date().toISOString(), campaign_draft: null,
      campaign_status: next ? 'active' : 'completed', campaign_next_due: next ? addDays(next.day - cur.day) : null,
      ...(!c.stage || c.stage === 'New' || c.stage === 'Ready to contact' ? { stage: 'Contacted' } : {}),
    }, next ? `Email ${step} marked as sent. Next email due ${formatDate(addDays(next.day - cur.day))}` : 'Last email sent: campaign completed for this contact');
    setOpen(null); setDraft(null);
  };

  const exportDue = () => downloadCsv(`campaign-due-${today()}.csv`, ['Company', 'Contact person', 'Job title', 'Email', 'Email no.', 'Subject', 'Body'],
    groups.due.map(c => [c.company, c.full_name, c.role, c.email, `${(c.campaign_step || 0) + 1} of 5`, c.campaign_draft?.subject ?? '', c.campaign_draft?.body ?? '']));

  const tabs: { id: Tab; label: string }[] = [
    { id: 'due', label: `Due now (${groups.due.length})` }, { id: 'waiting', label: `Waiting (${groups.waiting.length})` },
    { id: 'replied', label: `Replied (${groups.replied.length})` }, { id: 'finished', label: `Finished or stopped (${groups.finished.length})` },
  ];

  return (
    <>
      <PageHeader eyebrow="03 · Reach out and win" title={<>Email campaign <span className="ml-1 rounded-full bg-brand-50 px-2.5 py-0.5 align-middle text-sm font-bold text-brand-600">{rows.length}</span></>}
        sub={`${groups.due.length} emails due · ${sent} sent · ${groups.replied.length} replied. Add people from the Opportunity Pipeline: tick accounts, then “Add to email campaign”.`}
        actions={<>
          <button className="btn" onClick={() => setShowStrategy(v => !v)}>{showStrategy ? 'Hide strategy' : 'Show the strategy'}</button>
          <button className="btn" onClick={exportDue} disabled={!groups.due.length}><Download className="h-3.5 w-3.5" /> Export due emails</button>
        </>} />
      {notSetUp && <ErrorNote message="Run supabase/migrations/012_scoring_stages_campaigns.sql in Supabase to set up campaigns." />}

      {showStrategy && (
        <div className="mb-4 grid gap-3 lg:grid-cols-2">
          <section className="card p-4">
            <h2 className="mb-2 text-sm font-bold">The sequence: first email + 4 follow-ups</h2>
            <ol className="space-y-2">
              {EMAIL_SEQUENCE.map(s => (
                <li key={s.step} className="flex gap-3 text-xs">
                  <span className="flex h-6 w-14 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">Day {s.day}</span>
                  <span><b>{s.name}</b> · {s.words}<span className="block text-gray-600">{s.goal}</span><span className="block text-gray-500">{s.guidance}</span></span>
                </li>
              ))}
            </ol>
          </section>
          <section className="card p-4">
            <h2 className="mb-2 text-sm font-bold">How to run it</h2>
            <ul className="space-y-2 text-xs">{EMAIL_PLAYBOOK.map(p => <li key={p.title}><b>{p.title}:</b> <span className="text-gray-700">{p.text}</span></li>)}</ul>
          </section>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${tab === t.id ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-line bg-white text-gray-600 hover:border-brand-500'}`}>{t.label}</button>
        ))}
      </div>

      {list.error && !notSetUp && <ErrorNote message={list.error} />}
      {list.loading ? <Spinner /> : shown.length === 0 ? (
        <div className="card"><Empty>{rows.length ? 'Nobody here.' : 'No one in the campaign yet. In the Opportunity Pipeline, tick the accounts to email and click “Add to email campaign”.'}</Empty></div>
      ) : (
        <div className="space-y-2">
          {shown.map(c => {
            const next = (c.campaign_step || 0) + 1;
            const step = EMAIL_SEQUENCE.find(s => s.step === next);
            return (
              <div key={c.id} className="card p-3">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-[220px] flex-1 text-xs">
                    <div className="text-sm font-bold">{c.full_name} <span className="font-normal text-gray-500">· {c.role || 'title not known'}</span></div>
                    <div className="font-semibold text-brand-600">{c.company}</div>
                    <div className="text-gray-600">{c.email || <span className="text-red-600">No email yet: get it from the agency first</span>} · {whoTheyAre(c.role).label}</div>
                  </div>
                  <div className="text-xs text-gray-600">
                    {c.campaign_status === 'active' && step && <><b>Email {next} of 5</b> · {step.name}<div>{c.campaign_next_due ? `Due ${formatDate(c.campaign_next_due)}` : 'Due now'}{c.campaign_last_sent_at ? ` · last sent ${formatDate(c.campaign_last_sent_at)}` : ''}</div></>}
                    {c.campaign_status === 'replied' && <span className="font-semibold text-teal-700">Replied after email {c.campaign_step}</span>}
                    {c.campaign_status === 'completed' && <span>All 5 emails sent</span>}
                    {c.campaign_status === 'stopped' && <span>Stopped after email {c.campaign_step}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.campaign_status === 'active' && (
                      <button className="btn-primary" disabled={busy === c.id || !c.email} onClick={() => write(c)}>
                        {busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {c.campaign_draft?.step === next ? `Open email ${next}` : `Write email ${next}`}
                      </button>
                    )}
                    {c.campaign_status === 'active' && <button className="btn" onClick={() => update(c, { campaign_status: 'replied', campaign_next_due: null, stage: 'Responded' }, `${c.full_name} marked as replied: campaign stopped for them`)}><MessageSquareReply className="h-3.5 w-3.5" /> Replied</button>}
                    {c.campaign_status === 'active' && <button className="btn" onClick={() => update(c, { campaign_status: 'stopped', campaign_next_due: null }, 'Stopped')}><X className="h-3.5 w-3.5" /> Stop</button>}
                    {c.campaign_status !== 'active' && <button className="btn" onClick={() => update(c, { campaign_status: '', campaign_step: 0, campaign_next_due: null, campaign_draft: null }, 'Removed from the campaign')}>Remove</button>}
                  </div>
                </div>
                {open === c.id && draft && (
                  <div className="mt-3 space-y-2 rounded-xl border border-brand-100 bg-brand-50/30 p-3">
                    <input className="field text-sm font-semibold" value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} aria-label="Subject" />
                    <textarea className="field min-h-[180px] text-sm" value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} aria-label="Email" />
                    <div className="flex flex-wrap gap-1.5">
                      <a className="btn" href={`mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}><Mail className="h-3.5 w-3.5" /> Open in my email</a>
                      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`); toast('Copied'); } catch { toast('Could not copy'); } }}><Copy className="h-3.5 w-3.5" /> Copy</button>
                      <button className="btn" onClick={async () => { await supabase.from('contacts').update({ campaign_draft: draft }).eq('id', c.id); toast('Draft saved'); list.reload(); }}><Check className="h-3.5 w-3.5" /> Save draft</button>
                      <button className="btn-primary ml-auto" onClick={() => markSent(c)}><Send className="h-3.5 w-3.5" /> I have sent it</button>
                    </div>
                    <p className="text-[11px] text-gray-500">Read and adjust before sending. Send it from your own mailbox, then click “I have sent it”: the next email is scheduled automatically.</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
