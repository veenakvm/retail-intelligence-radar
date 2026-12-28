import { useId, useState } from 'react';
import { Check, Copy, Linkedin, Loader2, Mail, MessageSquareWarning, Phone, RefreshCw, Sparkles } from 'lucide-react';
import { buyingRoleOf, personaKeyFor } from '../lib/icpPlaybook';
import { usePlaybook } from '../lib/playbookStore';
import { whoTheyAre } from '../lib/icp';
import { supabase } from '../lib/supabase';
import { Dialog } from './overlay';
import { ErrorNote, useToast } from './ui';

interface Draft {
  angle: string;
  linkedin_connection: string;
  linkedin_followup: string;
  email_subject: string;
  email_body: string;
  call_conversation?: { stage: string; speaker: 'You' | 'Prospect'; line: string }[];
  // Older drafts
  call_opener?: string;
  call_questions?: string[];
  voicemail: string;
  pain?: string;
  hook?: string;
  persona_kpi?: string;
  followups?: { day: number; subject: string; body: string }[];
  objections?: { says: string; reply: string }[];
  // Older drafts
  likely_objection?: string;
  objection_reply?: string;
}

function CopyButton({ text }: { text: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return <button className="btn py-1" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); toast('Copied'); setTimeout(() => setCopied(false), 1500); }
    catch { toast('Could not copy: select the text instead'); }
  }}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button>;
}

function Block({ title, text, limit }: { title: string; text: string; limit?: number }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const over = limit != null && text.length > limit;
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="flex items-center gap-2">
          {limit != null && <span className={`text-[10px] ${over ? 'font-semibold text-red-600' : 'text-gray-400'}`}>{text.length}/{limit}</span>}
          <button className="btn py-1" onClick={async () => {
            try { await navigator.clipboard.writeText(text); setCopied(true); toast('Copied'); setTimeout(() => setCopied(false), 1500); }
            catch { toast('Could not copy: select the text instead'); }
          }}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button>
        </div>
      </div>
      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-800">{text}</p>
    </div>
  );
}

/**
 * Drafts LinkedIn, email and call outreach for a signal or opportunity with the "outreach" AI function.
 * Pass signalId and/or opportunityId; contact details are optional and pre-filled when known.
 */
export function OutreachDialog({ title, signalId, opportunityId, contact: initialContact, people, onClose }: {
  title: string;
  signalId?: string | null;
  opportunityId?: string | null;
  contact?: { name?: string; role?: string; email?: string; buying_role?: string } | null;
  /** The account's contacts, to pick who to write to. */
  people?: { id: string; full_name: string; role: string; email: string; buying_role?: string }[];
  onClose: () => void;
}) {
  const [contact, setContact] = useState(initialContact ?? null);
  const [name, setName] = useState(contact?.name ?? '');
  const [role, setRole] = useState(contact?.role ?? '');
  const [tone, setTone] = useState('');
  const pb = usePlaybook();
  const [persona, setPersona] = useState(() => personaKeyFor(whoTheyAre(contact?.role).rank, contact?.role));
  const [buyingRole, setBuyingRole] = useState(() => buyingRoleOf({ role: contact?.role, buying_role: contact?.buying_role }, pb));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [serviceLine, setServiceLine] = useState<string | null>(null);
  const [tab, setTab] = useState<'linkedin' | 'email1' | 'email2' | 'email3' | 'email4' | 'call' | 'objections'>('linkedin');
  const [setup, setSetup] = useState(false);
  const uid = useId();

  const generate = async () => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.functions.invoke('outreach', {
      body: { signal_id: signalId ?? undefined, opportunity_id: opportunityId ?? undefined, contact: { name: name.trim(), role: role.trim() }, persona, buying_role: buyingRole || undefined, tone: tone.trim() || undefined },
    });
    setBusy(false);
    if (error) {
      let detail = error.message;
      try { detail = (await (error as { context?: Response }).context?.json())?.error ?? detail; } catch { /* keep default */ }
      if (/not found|404|Failed to send/i.test(detail)) detail += ' (if this persists, the outreach AI service may not be deployed yet)';
      setErr(detail);
      return;
    }
    setDraft(data.draft as Draft); setSetup(false); setTab('linkedin');
    setServiceLine(data.service_line ?? null);
  };

  type Tab = 'linkedin' | 'email1' | 'email2' | 'email3' | 'email4' | 'call' | 'objections';
  const fu = draft?.followups ?? [];
  const pick = (id: string) => {
    const c = people?.find(x => x.id === id);
    const next = c ? { name: c.full_name, role: c.role, email: c.email, buying_role: c.buying_role } : null;
    setContact(next); setName(next?.name ?? ''); setRole(next?.role ?? '');
    setPersona(personaKeyFor(whoTheyAre(next?.role).rank, next?.role));
    setBuyingRole(buyingRoleOf({ role: next?.role, buying_role: next?.buying_role }, pb));
  };
  const tabs: { id: Tab; label: string; icon: typeof Mail; show: boolean }[] = [
    { id: 'linkedin', label: 'LinkedIn', icon: Linkedin, show: true },
    { id: 'email1', label: 'Email 1', icon: Mail, show: true },
    ...[0, 1, 2].map(i => ({ id: `email${i + 2}` as Tab, label: `Email ${i + 2}${fu[i] ? ` · day ${fu[i].day}` : ''}`, icon: Mail, show: !!fu[i] })),
    { id: 'call', label: 'Phone call', icon: Phone, show: true },
    { id: 'objections', label: 'Objections', icon: MessageSquareWarning, show: !!draft?.objections?.length },
  ];
  const mailto = (subject: string, body: string) => contact?.email ? `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : null;
  const personaName = pb.personas.find(p => p.key === persona)?.name;
  const roleLabel = pb.roles.find(r => r.key === buyingRole)?.name;
  const callScript = (draft?.call_conversation ?? []).map(t => `${t.speaker === 'You' ? 'You' : 'Them'}: ${t.line}`).join('\n');
  const step = (n: number, what: string) => <p className="mb-2 text-[11px] text-gray-500"><b className="text-gray-700">Step {n} of 6.</b> {what}</p>;

  return (
    <Dialog title={`Draft outreach: ${title}`} onClose={onClose} wide fill={draft && !setup ? 'full' : 'fit'}>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {(!draft || setup) ? (
          <div className="shrink-0 space-y-3 overflow-y-auto">
            {!!people?.length && (
              <div><label className="label" htmlFor={`${uid}-who`}>Write to</label>
                <select id={`${uid}-who`} className="field" value={people.find(p => p.full_name === name)?.id ?? ''} onChange={e => pick(e.target.value)}>
                  <option value="">Someone else (type the name and role below)</option>
                  {people.map(p => <option key={p.id} value={p.id}>{p.full_name}{p.role ? ` · ${p.role}` : ''}</option>)}
                </select></div>)}
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor={`${uid}-name`}>Contact name</label><input id={`${uid}-name`} className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Leave blank to use [First name]" /></div>
              <div><label className="label" htmlFor={`${uid}-role`}>Their role</label><input id={`${uid}-role`} className="field" value={role} onChange={e => { setRole(e.target.value); setPersona(personaKeyFor(whoTheyAre(e.target.value).rank, e.target.value)); if (!contact?.buying_role) setBuyingRole(buyingRoleOf({ role: e.target.value }, pb)); }} placeholder="e.g. Head of Quality Engineering" /></div>
              <div className="sm:col-span-2"><label className="label" htmlFor={`${uid}-persona`}>Buyer persona (from the Scoring tab)</label>
                <select id={`${uid}-persona`} className="field" value={persona} onChange={e => setPersona(e.target.value)}>
                  {pb.personas.map(p => <option key={p.key} value={p.key}>{p.name}: {p.focus.split('.')[0]}</option>)}
                </select>
                <p className="mt-1 text-[11px] text-gray-500">Core message: “{pb.personas.find(p => p.key === persona)?.message}”</p></div>
              <div className="sm:col-span-2"><label className="label" htmlFor={`${uid}-brole`}>Buying role (from the Scoring tab)</label>
                <select id={`${uid}-brole`} className="field" value={buyingRole} onChange={e => setBuyingRole(e.target.value)}>
                  <option value="">Not set</option>
                  {pb.roles.map(r => <option key={r.key} value={r.key}>{r.name}: {r.does}</option>)}
                </select>
                {buyingRole && <p className="mt-1 text-[11px] text-gray-500">How to engage: {pb.roles.find(r => r.key === buyingRole)?.approach}</p>}</div>
              <div className="sm:col-span-2"><label className="label" htmlFor={`${uid}-tone`}>Tone or angle (optional)</label>
                <input id={`${uid}-tone`} className="field" value={tone} onChange={e => setTone(e.target.value)} placeholder="e.g. more formal; mention the Diwali sale; we met at Retail Tech Summit" /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-primary" onClick={generate} disabled={busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : draft ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                {busy ? 'Drafting… (about a minute)' : draft ? 'Draft again' : 'Draft outreach'}
              </button>
              {draft && <button className="btn" onClick={() => setSetup(false)}>Back to the draft</button>}
              <span className="text-[11px] text-gray-500">Writes the full sequence: LinkedIn, 4 emails and a phone conversation, from the account research, the persona and the buying role. Check every fact before sending.</span>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg bg-[#f4f7fb] px-3 py-2 text-xs">
            <span><b>{name || '[First name]'}</b>{role ? ` · ${role}` : ''}{personaName ? ` · ${personaName}` : ''}{roleLabel ? ` · ${roleLabel}` : ''}</span>
            <button className="btn ml-auto py-1" onClick={() => setSetup(true)}><RefreshCw className="h-3.5 w-3.5" /> Change and draft again</button>
          </div>
        )}
        {err && <ErrorNote message={err} />}

        {draft && !setup && (
          <>
            <div className="shrink-0 rounded-lg border border-line p-2.5 text-xs">
              <span className="font-semibold">Angle: </span>{draft.angle}
              {draft.hook && <span className="mt-0.5 block text-[11px] text-gray-600"><b>Hook:</b> {draft.hook}</span>}
              <span className="mt-0.5 block text-[11px] text-gray-500">{draft.persona_kpi ? `Speaks to: ${draft.persona_kpi} · ` : ''}{draft.pain ? `Pain point: ${draft.pain}` : ''}{serviceLine ? ` · Service line: ${serviceLine}` : ''}</span>
            </div>
            <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-line" role="tablist">
              {tabs.filter(t => t.show).map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                    className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-semibold ${tab === t.id ? 'border-brand-500 text-brand-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
                    <Icon className="h-3.5 w-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1" role="tabpanel">
              {tab === 'linkedin' && (
                <div className="space-y-2">
                  {step(1, 'Send the connection request first. Send the message once they accept, before the first email.')}
                  <Block title="Connection request" text={draft.linkedin_connection} limit={300} />
                  <Block title="Message after they accept" text={draft.linkedin_followup} />
                </div>
              )}
              {tab === 'email1' && (
                <div className="space-y-2">
                  {step(2, 'The first email. Send it on day 1, or a day after the LinkedIn message.')}
                  <Block title="Subject" text={draft.email_subject} />
                  <Block title="Email 1" text={draft.email_body} />
                  {mailto(draft.email_subject, draft.email_body) && <a className="btn-primary inline-flex" href={mailto(draft.email_subject, draft.email_body)!}><Mail className="h-3.5 w-3.5" /> Open in my email app</a>}
                </div>
              )}
              {[0, 1, 2].map(i => tab === `email${i + 2}` && fu[i] && (
                <div key={i} className="space-y-2">
                  {step(i + 3, `Send on day ${fu[i].day} if there is no reply, in the same thread as Email 1.`)}
                  <Block title="Subject" text={fu[i].subject} />
                  <Block title={`Email ${i + 2}`} text={fu[i].body} />
                  {mailto(fu[i].subject, fu[i].body) && <a className="btn-primary inline-flex" href={mailto(fu[i].subject, fu[i].body)!}><Mail className="h-3.5 w-3.5" /> Open in my email app</a>}
                  {i === 1 && <p className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">Attach the <a className="font-semibold underline" href={`${import.meta.env.BASE_URL}AlgoShack-Retail-Brochure.pdf`} target="_blank" rel="noreferrer">AlgoShack retail brochure (PDF)</a> to this email. The offer comes from the Scoring tab (Email 3 offer): make sure the team can deliver it before sending.</p>}
                  {i === 2 && fu.length > 3 && fu.slice(3).map((f, j) => <Block key={j} title={`Extra follow-up · day ${f.day} · ${f.subject}`} text={f.body} />)}
                </div>
              ))}
              {tab === 'call' && (
                <div className="space-y-2">
                  {step(6, 'Call after Email 2 or when they open your emails. The aim is a booked 30-minute session, not a pitch.')}
                  {draft.call_conversation?.length ? (
                    <div className="rounded-xl border border-line p-3">
                      <div className="mb-2 flex items-center justify-between gap-2"><div className="text-[13px] font-semibold">The conversation, from hello to a booked meeting</div><CopyButton text={callScript} /></div>
                      <ol className="space-y-1.5">
                        {draft.call_conversation.map((t, i) => {
                          const first = i === 0 || draft.call_conversation![i - 1].stage !== t.stage;
                          return (
                            <li key={i}>
                              {first && <div className="mb-1 mt-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">{t.stage}</div>}
                              <div className={`flex ${t.speaker === 'You' ? '' : 'justify-end'}`}>
                                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${t.speaker === 'You' ? 'rounded-tl-sm bg-brand-50 text-gray-900' : 'rounded-tr-sm bg-gray-100 text-gray-800'}`}>
                                  <span className="mr-1 text-[10px] font-bold uppercase text-gray-500">{t.speaker === 'You' ? 'You' : 'Them'}</span>{t.line}
                                </div>
                              </div>
                            </li>);
                        })}
                      </ol>
                    </div>
                  ) : (
                    <>
                      {draft.call_opener && <Block title="Opener" text={draft.call_opener} />}
                      {draft.call_questions?.length ? <Block title="Discovery questions" text={draft.call_questions.map((q, i) => `${i + 1}. ${q}`).join('\n')} /> : null}
                    </>
                  )}
                  <Block title="If you get voicemail" text={draft.voicemail} />
                </div>
              )}
              {tab === 'objections' && (
                <div className="space-y-2">
                  {(draft.objections ?? []).map((o, i) => <Block key={i} title={`If they say: “${o.says}”`} text={o.reply} />)}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
