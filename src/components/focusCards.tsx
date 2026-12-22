// Count cards for each priority (Top priority, Must watch) and source, used on the pipeline, contacts and weekly report.
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { FOCUS, SOURCES, contactSourceOf, sourceOf, type SourceValue } from '../lib/focus';
import { priorityName } from './qaIntel';
import type { Opportunity } from '../lib/types';

export type Counts = { focus: Record<string, number>; source: Record<string, number>; total: number; hiring?: number; hiringChecked?: number };
/** Hiring QA now: the QA hiring check or the account lookup found open QA roles. */
export const hiringQa = (o: { icp_breakdown?: Record<string, { met: boolean }> | null; hiring_qa?: string | null }) => o.icp_breakdown?.qa_hiring_now?.met ?? o.hiring_qa === 'Yes';
const hiringKnown = (o: { icp_breakdown?: Record<string, { met: boolean }> | null; hiring_qa?: string | null }) => !!o.icp_breakdown?.qa_hiring_now || o.hiring_qa === 'Yes' || o.hiring_qa === 'No';
export const hiringCounts = <T extends Parameters<typeof hiringQa>[0]>(items: T[]) => ({ hiring: items.filter(hiringQa).length, hiringChecked: items.filter(hiringKnown).length });
export const emptyCounts = (): Counts => ({ focus: Object.fromEntries(FOCUS.map(f => [f.value, 0])), source: Object.fromEntries(SOURCES.map(s => [s.value, 0])), total: 0 });
export function countBy<T>(items: T[], focusOf: (t: T) => string | undefined, srcOf: (t: T) => SourceValue): Counts {
  const c = emptyCounts();
  for (const t of items) { const f = focusOf(t); if (f && f in c.focus) c.focus[f]++; c.source[srcOf(t)]++; c.total++; }
  return c;
}

export function FocusSourceCards({ counts, activeFocus, activeSource, onFocus, onSource, sourceMeaning, compact, focusOnly, hiringActive, onHiring }: {
  counts: Counts; activeFocus?: string; activeSource?: string;
  onFocus?: (v: string) => void; onSource?: (v: string) => void; sourceMeaning?: Record<string, string>; compact?: boolean; focusOnly?: boolean;
  hiringActive?: boolean; onHiring?: () => void;
}) {
  const card = (key: string, n: number, label: React.ReactNode, cls: string, on: boolean, click?: () => void, title?: string) => {
    const body = <><div className={`${compact ? 'text-xl' : 'text-2xl'} font-bold leading-none`}>{n.toLocaleString('en-IN')}</div><div className="mt-1 text-[11px] font-semibold">{label}</div></>;
    const c = `rounded-xl p-3 text-left ${cls} ${on ? 'ring-2 ring-offset-2 ring-gray-800' : ''}`;
    return click
      ? <button key={key} onClick={click} aria-pressed={on} title={title} className={`${c} transition hover:opacity-90`}>{body}</button>
      : <div key={key} title={title} className={c}>{body}</div>;
  };
  const scored = FOCUS.reduce((t, f) => t + (counts.focus[f.value] ?? 0), 0);
  return (
    <div>
    <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${focusOnly ? '' : counts.hiring != null ? 'lg:grid-cols-7' : 'lg:grid-cols-6'}`}>
      {FOCUS.map(f => card(f.value, counts.focus[f.value] ?? 0, <>{f.icon} {f.value}</>, f.badge, activeFocus === f.value,
        onFocus && (() => onFocus(activeFocus === f.value ? '' : f.value)), f.meaning))}
      {counts.hiring != null && card('hiring', counts.hiring, '🧑‍💻 Hiring QA now', 'border-2 border-teal-600 bg-white text-teal-800', !!hiringActive, onHiring,
        `Accounts with open QA, SDET, test-automation or V&V roles. ${counts.hiringChecked ?? 0} checked so far.`)}
      {!focusOnly && SOURCES.map(x => card(x.value, counts.source[x.value] ?? 0, x.value, x.badge, activeSource === x.value,
        onSource && (() => onSource(activeSource === x.value ? '' : x.value)), sourceMeaning?.[x.value] ?? x.meaning))}
    </div>
    <p className="mt-1 text-[11px] text-gray-500">Priority from the score on the Scoring tab: {scored.toLocaleString('en-IN')} of {counts.total.toLocaleString('en-IN')} scored{counts.total > scored ? `, ${(counts.total - scored).toLocaleString('en-IN')} not scored yet (research not done)` : ''}.{counts.hiring != null ? ` QA hiring checked for ${(counts.hiringChecked ?? 0).toLocaleString('en-IN')} of ${counts.total.toLocaleString('en-IN')}: ${counts.hiring.toLocaleString('en-IN')} hiring now.` : ''}</p>
    </div>
  );
}

/** Every row of a table, 1,000 at a time (Supabase returns at most 1,000 per request). */
async function allRows<T>(table: string, cols: string): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(cols).range(from, from + 999);
    if (error) return { data: null, error };
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return { data: out, error: null };
  }
}

type OppLite = Opportunity & { contacts?: { role: string; do_not_contact?: boolean }[] };
type ContactLite = { id: string; company: string; opportunity_id: string | null; source: string; role?: string; do_not_contact?: boolean };
/** Accounts and contacts counted by priority and source, as they stand now. A contact's priority is its account's. */
export function useFocusSnapshot() {
  return useQuery<{ accounts: Counts; contacts: Counts }>(async () => {
    const [o, c] = await Promise.all([
      allRows<OppLite>('opportunities', '*'),
      allRows<ContactLite>('contacts', 'id, company, opportunity_id, source, role, do_not_contact'),
    ]);
    const error = o.error ?? c.error;
    if (error) return { data: null, error };
    const opps = o.data ?? [];
    const people = new Map<string, ContactLite[]>();
    for (const x of c.data ?? []) if (x.opportunity_id) people.set(x.opportunity_id, [...(people.get(x.opportunity_id) ?? []), x]);
    const pri = new Map(opps.map(x => [x.id, priorityName({ ...x, contacts: (people.get(x.id) ?? []).map(p => ({ role: p.role ?? '', do_not_contact: p.do_not_contact })) })]));
    const byId = new Map(opps.map(x => [x.id, x])), byName = new Map(opps.map(x => [x.company.toLowerCase(), x]));
    const accountOf = (x: ContactLite) => (x.opportunity_id && byId.get(x.opportunity_id)) || byName.get(x.company.toLowerCase());
    return { data: {
      accounts: { ...countBy(opps, x => pri.get(x.id), sourceOf), ...hiringCounts(opps) },
      contacts: countBy(c.data ?? [], x => { const a = accountOf(x); return a ? pri.get(a.id) : undefined; }, contactSourceOf),
    }, error: null };
  }, []);
}
