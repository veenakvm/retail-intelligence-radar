// The Scoring tab: AlgoShack's ICP, account score, buyer personas and messaging as one ready reckoner
// for sales and marketing. Everyone on the team can edit; scores across the app update as soon as it is saved.
import { useMemo, useState } from 'react';
import { ArrowRight, Pencil, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { DEFAULT_PLAYBOOK, PRIORITIES, ROLE_BADGE, type Criterion, type Playbook } from '../lib/icpPlaybook';
import { playbookMeta, setPlaybook, usePlaybook } from '../lib/playbookStore';
import { timeAgo } from '../lib/format';
import { ErrorNote, PageHeader, useToast } from '../components/ui';

const SECTIONS = [
  ['priority', 'Priority rules'], ['score', 'Account score'], ['personas', 'Buyer personas'], ['roles', 'Buying committee'], ['verticals', 'Verticals'],
  ['exclusive', 'Beyond LinkedIn & Apollo'], ['pains', 'Pain points'], ['triggers', 'Buying triggers'], ['say', 'What to say'], ['facts', 'Facts and numbers'], ['offers', 'Email 3 offer'], ['negative', 'Not a fit'],
] as const;

/** Text that becomes an input (or a textarea when long) in edit mode. */
function T({ edit, value, onChange, long, className = '', placeholder }: { edit: boolean; value: string; onChange: (v: string) => void; long?: boolean; className?: string; placeholder?: string }) {
  if (!edit) return <span className={`whitespace-pre-line ${className}`}>{value || <span className="text-gray-400">—</span>}</span>;
  return long
    ? <textarea className={`field min-h-[64px] py-1 text-xs ${className}`} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
    : <input className={`field py-1 text-xs ${className}`} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />;
}

function Section({ id, title, sub, children, onReset, edit }: { id: string; title: string; sub?: React.ReactNode; children: React.ReactNode; onReset?: () => void; edit: boolean }) {
  return (
    <section id={`pb-${id}`} className="card scroll-mt-20 p-4">
      <div className="mb-3 flex flex-wrap items-start gap-2">
        <div className="flex-1"><h2 className="text-[15px] font-bold">{title}</h2>{sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}</div>
        {edit && onReset && <button className="btn py-1 text-[11px]" onClick={onReset}><RotateCcw className="h-3 w-3" /> Back to the ICP deck</button>}
      </div>
      {children}
    </section>
  );
}

/** Signals the Radar researches in public sources that LinkedIn and Apollo do not give (ready reckoner). */
const EXCLUSIVE = [
  { what: 'QA hiring now', how: 'Open QA, SDET, automation and V&V roles on careers pages, Naukri, Instahyre, Indeed and LinkedIn Jobs, with count and titles', why: 'A capacity gap you can fill this quarter; the job post also names their test stack', scored: true },
  { what: 'App quality in public', how: 'Play Store and App Store rating and recent reviews about crashes, bugs, payment or checkout failures; outages during sales in the news', why: 'Proof of customer-visible defects: the strongest opening line', scored: true },
  { what: 'Release cadence', how: 'App-store version history, changelogs and release notes', why: 'Weekly releases mean weekly regression: the pain algoQA removes', scored: true },
  { what: 'Who tests today, and with what', how: 'Selenium, Playwright, Cypress or Appium in job descriptions; IT services vendors named in case studies and press', why: 'Script maintenance pain, or a vendor contract to replace at renewal', scored: true },
  { what: 'Platform launches and replatforming', how: 'Press, app stores and tech blogs, with month and year', why: 'Every new app or platform needs a regression suite built fast', scored: true },
  { what: 'Peak-sale calendar', how: 'Festive and sale dates (Big Billion Days, Diwali, Black Friday), quick-commerce city launches', why: 'Timing: reach digital-commerce teams before the code freeze', scored: false },
  { what: 'Regulatory events', how: 'FDA 510(k) clearances, IEC 62304 findings, RBI digital-lending directions, PCI DSS and SOC 2 audits', why: 'Traceability and audit evidence are a must-have, not a nice-to-have', scored: false },
  { what: 'GCC maturity and product ownership', how: 'Nasscom–Zinnov GCC data, centre announcements, product lines moving to India', why: 'More scope with flat headcount: the GCC centre head’s pain', scored: true },
  { what: 'AI mandates', how: 'Annual reports, earnings calls and leadership interviews', why: 'A budget line for measurable AI: AI-augmented QE fits it', scored: true },
];

export default function ScoringPlaybook() {
  const toast = useToast();
  const saved = usePlaybook();
  const meta = playbookMeta();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<Playbook>(saved);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<'company' | 'gcc'>('company');
  const pb = edit ? draft : saved;
  const set = <K extends keyof Playbook>(k: K, v: Playbook[K]) => setDraft(d => ({ ...d, [k]: v }));
  const setRow = <K extends keyof Playbook>(k: K, i: number, patch: object) =>
    setDraft(d => ({ ...d, [k]: (d[k] as unknown as object[]).map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const delRow = (k: keyof Playbook, i: number) => setDraft(d => ({ ...d, [k]: (d[k] as unknown as object[]).filter((_, j) => j !== i) }));
  const addRow = (k: keyof Playbook, row: object) => setDraft(d => ({ ...d, [k]: [...(d[k] as unknown as object[]), row] }));
  const reset = (k: keyof Playbook) => setDraft(d => ({ ...d, [k]: DEFAULT_PLAYBOOK[k] }));

  const save = async () => {
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const row = { id: 1, data: draft, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null };
    const { error } = await supabase.from('playbook_settings').upsert(row);
    setBusy(false);
    if (error) return toast(/playbook_settings|schema cache|does not exist/i.test(error.message) ? 'Run supabase/migrations/025_playbook_and_intel.sql in Supabase first.' : 'Could not save: ' + error.message);
    setPlaybook(draft, { updated_at: row.updated_at, updated_by: row.updated_by });
    setEdit(false);
    toast('Saved: scores and priorities across the app now use these rules');
  };

  const crit = pb[card];
  const total = crit.filter(c => c.active).reduce((t, c) => t + (c.points || 0), 0);
  const exclusivePts = crit.filter(c => c.active && c.exclusive).reduce((t, c) => t + (c.points || 0), 0);
  const nav = useMemo(() => SECTIONS.map(([id, label]) => (
    <a key={id} href={`#pb-${id}`} className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-600 hover:border-brand-500 hover:text-brand-600">{label}</a>)), []);

  return (
    <>
      <PageHeader eyebrow="Ready reckoner" title="Scoring and ICP playbook"
        sub="Who to target, how every account is scored, who to talk to and what to say, from AlgoShack’s Target ICP deck. Anyone on the team can edit it; scores and priorities across the app change as soon as it is saved."
        actions={edit ? <>
          <button className="btn-primary" onClick={save} disabled={busy}><Save className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Save'}</button>
          <button className="btn" onClick={() => { setDraft(saved); setEdit(false); }}><X className="h-3.5 w-3.5" /> Cancel</button>
        </> : <button className="btn-primary" onClick={() => { setDraft(saved); setEdit(true); }}><Pencil className="h-3.5 w-3.5" /> Edit</button>} />
      {meta.missing && <ErrorNote message="Showing the ICP deck’s defaults. To save changes, run supabase/migrations/025_playbook_and_intel.sql in Supabase." />}
      {meta.updated_at && <p className="-mt-2 mb-3 text-[11px] text-gray-500">Last changed {timeAgo(meta.updated_at)}.</p>}

      <div className="card mb-3 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-500">How the Radar works</p>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {['Signals: QA-relevant news, every day', 'Score: these rules, out of 100', 'Research: public sources, incl. what LinkedIn and Apollo miss', 'Persona outreach: email + 4 follow-ups, LinkedIn, call', 'Rep reviews and sends', 'Weekly report'].map((s, i, a) => (
            <span key={s} className="flex items-center gap-1.5"><span className={`rounded-lg px-2 py-1 font-semibold ${i === 1 ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-700'}`}>{s}</span>{i < a.length - 1 && <ArrowRight className="h-3 w-3 text-gray-400" />}</span>))}
          <span className="text-gray-500">→ replies and wins feed back into the scoring.</span>
        </div>
      </div>
      <nav className="sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap gap-1.5 bg-[#f4f7fb]/95 px-1 py-2 backdrop-blur">{nav}</nav>

      <div className="space-y-3">
        <Section id="priority" title="Priority rules" edit={edit} onReset={() => reset('thresholds')}
          sub="Every account gets a score out of 100 from the account score below. The priority replaces the old manual Focus.">
          <div className="grid gap-2 sm:grid-cols-3">
            {PRIORITIES.map((p, i) => (
              <div key={p.name} className="rounded-xl border border-line p-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${p.badge}`}>{p.icon} {p.name}</span>
                {edit && i < 2 ? (
                  <label className="mt-2 flex items-center gap-2 text-xs">Score from
                    <input type="number" min={1} max={100} className="field w-20 py-1 text-xs" value={i === 0 ? draft.thresholds.top : draft.thresholds.watch}
                      onChange={e => set('thresholds', { ...draft.thresholds, [i === 0 ? 'top' : 'watch']: Math.max(1, Math.min(100, Number(e.target.value) || 0)) })} /></label>
                ) : null}
                <p className="mt-2 text-xs text-gray-600">{p.meaning(pb.thresholds)}</p>
              </div>))}
          </div>
        </Section>

        <Section id="score" title="Account score" edit={edit} onReset={() => reset(card)}
          sub={<>Points met ÷ points checked × 100. A criterion the lookup has not checked yet is left out, not counted against the account. India GCCs use the GCC scorecard. Criteria marked <b className="text-violet-700">not in LinkedIn / Apollo</b> come from public sources those tools don’t cover.</>}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {(['company', 'gcc'] as const).map(k => <button key={k} onClick={() => setCard(k)} aria-pressed={card === k}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${card === k ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-700'}`}>{k === 'company' ? 'Companies (USA and India)' : 'India GCCs'}</button>)}
            <span className="ml-auto text-xs text-gray-600">Total <b>{total}</b> points{exclusivePts ? <> · {exclusivePts} from beyond LinkedIn & Apollo</> : null}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead><tr><th className="th">Criterion</th><th className="th">How it is checked</th><th className="th w-20">Points</th>{edit && <><th className="th w-16">On</th><th className="th w-10"></th></>}</tr></thead>
              <tbody>
                {crit.map((c, i) => (!edit && !c.active) ? null : (
                  <tr key={c.key + i} className={c.active ? '' : 'opacity-50'}>
                    <td className="td text-xs font-semibold"><T edit={edit && c.check === 'research'} value={c.label} onChange={v => setRow(card, i, { label: v })} />
                      {c.exclusive && <span className="ml-1 whitespace-nowrap rounded bg-violet-50 px-1 text-[9px] font-semibold text-violet-700">not in LinkedIn / Apollo</span>}</td>
                    <td className="td text-xs text-gray-600"><T edit={edit && c.check === 'research'} long value={c.hint} onChange={v => setRow(card, i, { hint: v })} /></td>
                    <td className="td text-xs">{edit ? <input type="number" min={0} max={50} className="field w-16 py-1 text-xs" value={c.points} onChange={e => setRow(card, i, { points: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} /> : <b>{c.points}</b>}</td>
                    {edit && <><td className="td"><input type="checkbox" className="accent-brand-500" checked={c.active} onChange={e => setRow(card, i, { active: e.target.checked })} aria-label="Use this criterion" /></td>
                      <td className="td">{c.check === 'research' && <button className="text-gray-400 hover:text-red-600" onClick={() => delRow(card, i)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button>}</td></>}
                  </tr>))}
              </tbody>
            </table>
          </div>
          {edit && <button className="btn mt-2 py-1 text-xs" onClick={() => addRow(card, { key: `custom_${Date.now().toString(36)}`, label: '', hint: '', points: 5, check: 'research', active: true, exclusive: false } satisfies Criterion)}><Plus className="h-3 w-3" /> Add a criterion</button>}
          <p className="mt-2 text-[11px] text-gray-500">A new or changed criterion is checked the next time an account is looked up (“Look up again” on the account, or the daily research run). Buyer, champion and centre head come from the contacts saved on the account.</p>
        </Section>

        <Section id="personas" title="Buyer personas" edit={edit} onReset={() => reset('personas')}
          sub="Who to reach at every account, what they care about and the core message. Outreach drafts are written for the persona of the contact.">
          <div className="grid gap-2 md:grid-cols-2">
            {pb.personas.map((p, i) => (
              <div key={p.key} className="rounded-xl border border-line p-3 text-xs">
                <div className="mb-1 text-[13px] font-bold"><T edit={edit} value={p.name} onChange={v => setRow('personas', i, { name: v })} /></div>
                <div className="space-y-1.5">
                  <div><span className="label">Titles</span><T edit={edit} long value={p.titles} onChange={v => setRow('personas', i, { titles: v })} className="text-gray-700" /></div>
                  <div><span className="label">Cares about</span><T edit={edit} long value={p.cares} onChange={v => setRow('personas', i, { cares: v })} className="text-gray-700" /></div>
                  <div className="rounded-lg bg-brand-50/60 p-2"><span className="label">Core message</span><T edit={edit} long value={p.message} onChange={v => setRow('personas', i, { message: v })} className="font-medium text-gray-800" /></div>
                  <div><span className="label">Focus on</span><T edit={edit} long value={p.focus} onChange={v => setRow('personas', i, { focus: v })} className="text-gray-700" /></div>
                </div>
              </div>))}
          </div>
          <p className="mt-2 text-[11px] text-gray-500">For every account, find 5–6 people: CTO (or founder-CTO, GCC centre head), VP / Head of Engineering, VP / Head of Quality Engineering, Director of QA or Test Automation, a QA automation or test architect, and an engineering productivity leader (or, for a GCC, the global VP who sponsors the centre). Contact the champion first; stagger outreach across people at the same account.</p>
        </Section>

        <Section id="roles" title={`Buying committee: ${pb.roles.length} roles`} edit={edit} onReset={() => reset('roles')}
          sub="Every contact gets one of these roles, worked out from the job title (the title words below) or set by hand on the contact. Each account shows which roles are covered, and outreach drafts use the role's angle.">
          <div className="grid gap-2 md:grid-cols-2">
            {pb.roles.map((r, i) => (
              <div key={r.key} className="rounded-xl border border-line p-3 text-xs">
                <div className="mb-1 flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${ROLE_BADGE[r.key] ?? 'bg-gray-100'}`}><T edit={edit} value={r.name} onChange={v => setRow('roles', i, { name: v })} /></span>
                  <span className="text-gray-600"><T edit={edit} value={r.does} onChange={v => setRow('roles', i, { does: v })} /></span></div>
                <div className="space-y-1.5">
                  <div><span className="label">Typical titles</span><T edit={edit} long value={r.titles} onChange={v => setRow('roles', i, { titles: v })} className="text-gray-700" /></div>
                  <div><span className="label">Cares about</span><T edit={edit} long value={r.cares} onChange={v => setRow('roles', i, { cares: v })} className="text-gray-700" /></div>
                  <div className="rounded-lg bg-brand-50/60 p-2"><span className="label">How to engage</span><T edit={edit} long value={r.approach} onChange={v => setRow('roles', i, { approach: v })} className="font-medium text-gray-800" /></div>
                  {(edit || r.match) && <div><span className="label">Title words that identify this role</span><T edit={edit} long value={r.match} onChange={v => setRow('roles', i, { match: v })} className="text-[11px] text-gray-500" /></div>}
                </div>
              </div>))}
          </div>
          <p className="mt-2 text-[11px] text-gray-500">Title words are checked in this order: Gatekeeper, Budget Holder, Decision-Maker, Operational User, Influencer, End-User; the first match wins. Blockers can’t be seen from a title, so mark them on the contact. Aim to cover at least the Budget Holder, Decision-Maker and a QA Influencer at every Top priority account.</p>
        </Section>

        <Section id="verticals" title="Verticals" edit={edit} onReset={() => reset('verticals')}
          sub="Which companies are in, which are out, the size bands that set priority, and the triggers to look for. The account lookup uses these to categorise every account.">
          <div className="space-y-2">
            {pb.verticals.map((v, i) => (
              <details key={v.name + i} className="rounded-xl border border-line p-3 text-xs" open={edit && i === 0}>
                <summary className="cursor-pointer"><b className="text-[13px]">{v.name}</b> <span className="ml-1 rounded bg-gray-100 px-1.5 text-[10px] font-semibold text-gray-600">{v.tier}</span> <span className="text-gray-500">· {v.what}</span></summary>
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {edit && <div><span className="label">Name</span><T edit value={v.name} onChange={x => setRow('verticals', i, { name: x })} /></div>}
                  {edit && <div><span className="label">Tier</span><T edit value={v.tier} onChange={x => setRow('verticals', i, { tier: x })} /></div>}
                  {edit && <div className="md:col-span-2"><span className="label">What it is</span><T edit long value={v.what} onChange={x => setRow('verticals', i, { what: x })} /></div>}
                  <div><span className="label">Include</span><T edit={edit} long value={v.include} onChange={x => setRow('verticals', i, { include: x })} className="text-gray-700" /></div>
                  <div><span className="label">Exclude</span><T edit={edit} long value={v.exclude} onChange={x => setRow('verticals', i, { exclude: x })} className="text-gray-700" /></div>
                  <div><span className="label">Size band · USA</span><T edit={edit} value={v.size_usa} onChange={x => setRow('verticals', i, { size_usa: x })} /></div>
                  <div><span className="label">Size band · India</span><T edit={edit} value={v.size_india} onChange={x => setRow('verticals', i, { size_india: x })} /></div>
                  <div className="md:col-span-2"><span className="label">Triggers</span><T edit={edit} long value={v.triggers} onChange={x => setRow('verticals', i, { triggers: x })} className="text-gray-700" /></div>
                  <div className="md:col-span-2"><span className="label">Sub-categories (separate with ;)</span><T edit={edit} long value={v.subcategories} onChange={x => setRow('verticals', i, { subcategories: x })} className="text-gray-700" /></div>
                </div>
                {edit && <button className="mt-2 text-[11px] text-red-600 hover:underline" onClick={() => delRow('verticals', i)}>Remove this vertical</button>}
              </details>))}
          </div>
          {edit && <button className="btn mt-2 py-1 text-xs" onClick={() => addRow('verticals', { name: 'New vertical', tier: 'Tier 2', what: '', include: '', exclude: '', size_usa: '', size_india: '', triggers: '', subcategories: '' })}><Plus className="h-3 w-3" /> Add a vertical</button>}
        </Section>

        <Section id="exclusive" title="What the Radar finds that LinkedIn and Apollo don’t" edit={false}
          sub="LinkedIn and Apollo give people, titles and firmographics. These QA-specific signals come from job boards, app stores, news and filings, with the source and date on each account.">
          <div className="overflow-x-auto"><table className="w-full min-w-[720px]">
            <thead><tr><th className="th">Signal</th><th className="th">Where it comes from</th><th className="th">Why it matters for QA</th><th className="th w-24">In the score</th></tr></thead>
            <tbody>{EXCLUSIVE.map(x => <tr key={x.what}><td className="td text-xs font-semibold">{x.what}</td><td className="td text-xs text-gray-600">{x.how}</td><td className="td text-xs text-gray-700">{x.why}</td><td className="td text-xs">{x.scored ? <span className="rounded-full bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">Scored</span> : <span className="text-gray-500">Shown for timing</span>}</td></tr>)}</tbody>
          </table></div>
        </Section>

        <Section id="pains" title="Pain points and how algoQA helps" edit={edit} onReset={() => reset('pains')}
          sub="Match one pain to the account’s evidence; outreach leads with it.">
          <div className="overflow-x-auto"><table className="w-full min-w-[760px]">
            <thead><tr><th className="th">Pain point</th><th className="th">What it looks like</th><th className="th">Business impact</th><th className="th">How algoQA and SaSo help</th>{edit && <th className="th w-8"></th>}</tr></thead>
            <tbody>{pb.pains.map((p, i) => <tr key={i}>
              <td className="td text-xs font-semibold"><T edit={edit} value={p.pain} onChange={v => setRow('pains', i, { pain: v })} /></td>
              <td className="td text-xs"><T edit={edit} long value={p.looks_like} onChange={v => setRow('pains', i, { looks_like: v })} /></td>
              <td className="td text-xs"><T edit={edit} long value={p.impact} onChange={v => setRow('pains', i, { impact: v })} /></td>
              <td className="td text-xs"><T edit={edit} long value={p.help} onChange={v => setRow('pains', i, { help: v })} /></td>
              {edit && <td className="td"><button className="text-gray-400 hover:text-red-600" onClick={() => delRow('pains', i)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button></td>}</tr>)}</tbody>
          </table></div>
          {edit && <button className="btn mt-2 py-1 text-xs" onClick={() => addRow('pains', { pain: '', looks_like: '', impact: '', help: '' })}><Plus className="h-3 w-3" /> Add a pain point</button>}
        </Section>

        <Section id="triggers" title="Buying triggers (any vertical)" edit={edit} onReset={() => reset('triggers')} sub="The best prospects are going through one or more of these. Vertical triggers are under Verticals.">
          <Lines edit={edit} rows={pb.triggers} onChange={(i, v) => setRow('triggers', i, { text: v })} onDel={i => delRow('triggers', i)} onAdd={() => addRow('triggers', { text: '' })} />
        </Section>

        <Section id="say" title="What to say, and what to avoid" edit={edit} onReset={() => { reset('say'); reset('proof'); }}>
          <div className="overflow-x-auto"><table className="w-full min-w-[600px]">
            <thead><tr><th className="th">Say</th><th className="th">Avoid</th>{edit && <th className="th w-8"></th>}</tr></thead>
            <tbody>{pb.say.map((x, i) => <tr key={i}>
              <td className="td text-xs"><T edit={edit} long value={x.say} onChange={v => setRow('say', i, { say: v })} /></td>
              <td className="td text-xs text-gray-600"><T edit={edit} long value={x.avoid} onChange={v => setRow('say', i, { avoid: v })} /></td>
              {edit && <td className="td"><button className="text-gray-400 hover:text-red-600" onClick={() => delRow('say', i)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button></td>}</tr>)}</tbody>
          </table></div>
          {edit && <button className="btn mt-2 py-1 text-xs" onClick={() => addRow('say', { say: '', avoid: '' })}><Plus className="h-3 w-3" /> Add a line</button>}
          <p className="mb-1 mt-3 text-xs font-bold">Proof to use (always with “up to” for results; the drafts use only these)</p>
          <Lines edit={edit} rows={pb.proof} onChange={(i, v) => setRow('proof', i, { text: v })} onDel={i => delRow('proof', i)} onAdd={() => addRow('proof', { text: '' })} />
        </Section>

        <Section id="facts" title="Facts and numbers for outreach" edit={edit} onReset={() => reset('facts')}
          sub="Striking industry numbers the drafts may open with when an account's own facts are thin. Keep the source and year in brackets: the drafts quote them and use no other numbers. Add any your team has verified.">
          <Lines edit={edit} rows={pb.facts} onChange={(i, v) => setRow('facts', i, { text: v })} onDel={i => delRow('facts', i)} onAdd={() => addRow('facts', { text: '' })} />
        </Section>

        <Section id="offers" title="Email 3 offer" edit={edit} onReset={() => reset('offers')}
          sub="What Email 3 gives the buyer for free, together with the retail brochure. The drafts use the first offer unless the account suggests another. Only list offers the team can deliver.">
          <Lines edit={edit} rows={pb.offers} onChange={(i, v) => setRow('offers', i, { text: v })} onDel={i => delRow('offers', i)} onAdd={() => addRow('offers', { text: '' })} />
          <p className="mt-2 text-xs"><a className="font-semibold text-brand-600 hover:underline" href={`${import.meta.env.BASE_URL}AlgoShack-Retail-Brochure.pdf`} target="_blank" rel="noreferrer">Download the retail brochure (PDF)</a> <span className="text-gray-500">to attach to Email 3.</span></p>
        </Section>

        <Section id="negative" title="Not a fit (negative ICP)" edit={edit} onReset={() => reset('negative')} sub="Do not spend sales effort on companies that are:">
          <Lines edit={edit} rows={pb.negative} onChange={(i, v) => setRow('negative', i, { text: v })} onDel={i => delRow('negative', i)} onAdd={() => addRow('negative', { text: '' })} />
        </Section>
      </div>
    </>
  );
}

function Lines({ edit, rows, onChange, onDel, onAdd }: { edit: boolean; rows: { text: string }[]; onChange: (i: number, v: string) => void; onDel: (i: number) => void; onAdd: () => void }) {
  if (!edit) return <ul className="list-disc space-y-1 pl-5 text-xs text-gray-700">{rows.map((r, i) => <li key={i}>{r.text}</li>)}</ul>;
  return (
    <div className="space-y-1">
      {rows.map((r, i) => <div key={i} className="flex gap-1"><input className="field py-1 text-xs" value={r.text} onChange={e => onChange(i, e.target.value)} />
        <button className="text-gray-400 hover:text-red-600" onClick={() => onDel(i)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button></div>)}
      <button className="btn py-1 text-xs" onClick={onAdd}><Plus className="h-3 w-3" /> Add</button>
    </div>
  );
}
