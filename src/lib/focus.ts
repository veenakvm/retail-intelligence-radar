// Sales focus (the team's call, separate from the fit-score priority), where an account came from, and its dates.
import type { Opportunity } from './types';

export const FOCUS = [
  { value: 'Must win', icon: '🏆', badge: 'bg-red-800 text-white', ring: 'accent-red-800',
    meaning: 'Strategic account leadership wants. Keep pursuing it even if they are not buying yet.' },
  { value: 'Hot lead', icon: '🔥', badge: 'bg-orange-500 text-white', ring: 'accent-orange-500',
    meaning: 'Showing interest now: replied, asked for a meeting, demo or proposal. Act within 48 hours.' },
  { value: 'Must close', icon: '🎯', badge: 'bg-rose-500 text-white', ring: 'accent-rose-500',
    meaning: 'Close to a decision. Push to close this month or quarter.' },
  { value: 'Must add to pipeline', icon: '➕', badge: 'bg-blue-600 text-white', ring: 'accent-blue-600',
    meaning: 'Not engaged yet, but the team must start working it.' },
] as const;
export type FocusValue = (typeof FOCUS)[number]['value'] | '';
export const focusOf = (v?: string | null) => FOCUS.find(f => f.value === v);
/** 0 = Must win … 3 = Must add, 9 = no focus (for sorting). */
export const focusRank = (v?: string | null) => { const i = FOCUS.findIndex(f => f.value === v); return i < 0 ? 9 : i; };

export const SOURCES = [
  { value: 'Manually added', badge: 'bg-gray-100 text-gray-700', meaning: 'Added by a team member with “Add opportunity”.' },
  { value: 'Uploaded from CRM', badge: 'bg-violet-100 text-violet-800', meaning: 'Uploaded from a file: CRM export or personal contacts.' },
  { value: 'Sourced from public domain', badge: 'bg-teal-100 text-teal-800', meaning: 'Found by the radar in public news and filings.' },
] as const;
export type SourceValue = (typeof SOURCES)[number]['value'];
export const sourceOf = (o: Pick<Opportunity, 'source' | 'signal_id' | 'auto_created'>): SourceValue => {
  const s = SOURCES.find(x => x.value === o.source);
  if (s) return s.value;
  if (o.signal_id || o.auto_created) return 'Sourced from public domain';
  return o.source ? 'Uploaded from CRM' : 'Manually added';
};
export const sourceStyle = (v: string) => SOURCES.find(s => s.value === v)?.badge ?? 'bg-gray-100 text-gray-700';

export const DATES = [
  { key: 'next_followup_date', label: 'Next follow-up', hint: 'When the team should next contact them' },
  { key: 'expected_close_date', label: 'Expected close', hint: 'When the deal is expected to close' },
  { key: 'last_contacted_date', label: 'Last contacted', hint: 'When the team last spoke to or emailed them' },
] as const;
export type DateKey = (typeof DATES)[number]['key'];
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // IST
/** Follow-up today or earlier, on an open account. */
export const followUpDue = (o: Opportunity) => !!o.next_followup_date && o.stage !== 'Closed' && o.next_followup_date <= today();
export const fmtDay = (d?: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** How a contact was found, in the same three categories. */
export const contactSourceOf = (c: { source?: string | null }): SourceValue => {
  const s = c.source ?? '';
  if (SOURCES.some(x => x.value === s)) return s as SourceValue;
  if (/web search|in the news|news|linkedin|public/i.test(s)) return 'Sourced from public domain';
  if (/upload|crm|import|agency/i.test(s)) return 'Uploaded from CRM';
  return 'Manually added';
};
export const CONTACT_SOURCE_MEANING: Record<SourceValue, string> = {
  'Manually added': 'Added by a team member with “Add contact”.',
  'Uploaded from CRM': 'From a bulk upload (CRM export or personal contacts).',
  'Sourced from public domain': 'Found by the radar: web search, news articles or LinkedIn search.',
};
