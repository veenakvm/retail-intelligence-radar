// Count cards for each focus level and source, used on the pipeline, contacts, dashboard and weekly report.
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { FOCUS, SOURCES, contactSourceOf, sourceOf, type SourceValue } from '../lib/focus';

export type Counts = { focus: Record<string, number>; source: Record<string, number>; total: number };
export const emptyCounts = (): Counts => ({ focus: Object.fromEntries(FOCUS.map(f => [f.value, 0])), source: Object.fromEntries(SOURCES.map(s => [s.value, 0])), total: 0 });
export function countBy<T>(items: T[], focusOf: (t: T) => string | undefined, srcOf: (t: T) => SourceValue): Counts {
  const c = emptyCounts();
  for (const t of items) { const f = focusOf(t); if (f && f in c.focus) c.focus[f]++; c.source[srcOf(t)]++; c.total++; }
  return c;
}

export function FocusSourceCards({ counts, activeFocus, activeSource, onFocus, onSource, sourceMeaning, compact, focusOnly }: {
  counts: Counts; activeFocus?: string; activeSource?: string;
  onFocus?: (v: string) => void; onSource?: (v: string) => void; sourceMeaning?: Record<string, string>; compact?: boolean; focusOnly?: boolean;
}) {
  const card = (key: string, n: number, label: React.ReactNode, cls: string, on: boolean, click?: () => void, title?: string) => {
    const body = <><div className={`${compact ? 'text-xl' : 'text-2xl'} font-bold leading-none`}>{n.toLocaleString('en-IN')}</div><div className="mt-1 text-[11px] font-semibold">{label}</div></>;
    const c = `rounded-xl p-3 text-left ${cls} ${on ? 'ring-2 ring-offset-2 ring-gray-800' : ''}`;
    return click
      ? <button key={key} onClick={click} aria-pressed={on} title={title} className={`${c} transition hover:opacity-90`}>{body}</button>
      : <div key={key} title={title} className={c}>{body}</div>;
  };
  return (
    <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${focusOnly ? '' : 'lg:grid-cols-7'}`}>
      {FOCUS.map(f => card(f.value, counts.focus[f.value] ?? 0, <>{f.icon} {f.value}</>, f.badge, activeFocus === f.value,
        onFocus && (() => onFocus(activeFocus === f.value ? '' : f.value)), f.meaning))}
      {!focusOnly && SOURCES.map(x => card(x.value, counts.source[x.value] ?? 0, x.value, `border border-line ${x.badge}`, activeSource === x.value,
        onSource && (() => onSource(activeSource === x.value ? '' : x.value)), sourceMeaning?.[x.value] ?? x.meaning))}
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

type OppLite = { id: string; company: string; focus?: string; source?: string; signal_id: string | null; auto_created?: boolean };
type ContactLite = { id: string; company: string; opportunity_id: string | null; source: string };
/** Accounts and contacts counted by focus and source, as they stand now. A contact's focus is its account's. */
export function useFocusSnapshot() {
  return useQuery<{ accounts: Counts; contacts: Counts }>(async () => {
    const [o, c] = await Promise.all([
      allRows<OppLite>('opportunities', 'id, company, focus, source, signal_id, auto_created'),
      allRows<ContactLite>('contacts', 'id, company, opportunity_id, source'),
    ]);
    const error = o.error ?? c.error;
    if (error) return { data: null, error };
    const opps = o.data ?? [];
    const byId = new Map(opps.map(x => [x.id, x])), byName = new Map(opps.map(x => [x.company.toLowerCase(), x]));
    const accountOf = (x: ContactLite) => (x.opportunity_id && byId.get(x.opportunity_id)) || byName.get(x.company.toLowerCase());
    return { data: {
      accounts: countBy(opps, x => x.focus, sourceOf),
      contacts: countBy(c.data ?? [], x => accountOf(x)?.focus, contactSourceOf),
    }, error: null };
  }, []);
}
