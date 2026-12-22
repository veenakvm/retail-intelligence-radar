// Account priority (from the score on the Scoring tab: Top priority 80+, Must watch 50+), where an account came from, and its dates.
// The manual "Focus" (Must win / Hot lead / Must close) was replaced by this score-based priority.
import type { Opportunity } from './types';

export const FOCUS = [
  { value: 'Top priority', icon: '🔴', badge: 'bg-red-700 text-white', meaning: 'Score at or above the Top priority line on the Scoring tab (80+ out of 100 by default): start outreach now.' },
  { value: 'Must watch', icon: '🟠', badge: 'bg-amber-500 text-white', meaning: 'Score between the Must watch and Top priority lines (50–79 by default): strong fit; watch for a trigger and warm up the champion.' },
  { value: 'Nurture', icon: '⚪', badge: 'bg-gray-200 text-gray-800', meaning: 'Scored below the Must watch line (under 50 by default): keep in marketing nurture; do not spend sales time yet.' },
] as const;
export const focusOf = (v?: string | null) => FOCUS.find(f => f.value === v);
/** 0 = Top priority, 1 = Must watch, 2 = Nurture, 9 = not scored (for sorting). */
export const focusRank = (v?: string | null) => { const i = FOCUS.findIndex(f => f.value === v); return i < 0 ? 9 : i; };

export const SOURCES = [
  { value: 'Manually added', badge: 'bg-slate-600 text-white', meaning: 'Added by a team member with “Add opportunity”.' },
  { value: 'Uploaded from CRM', badge: 'bg-violet-600 text-white', meaning: 'Uploaded from a file: CRM export or personal contacts.' },
  { value: 'Sourced from signal', badge: 'bg-teal-600 text-white', meaning: 'Came from a news signal the radar found (public news and filings).' },
] as const;
export type SourceValue = (typeof SOURCES)[number]['value'];
export const sourceOf = (o: Pick<Opportunity, 'source' | 'signal_id' | 'auto_created'>): SourceValue => {
  if (o.source === 'Sourced from public domain') return 'Sourced from signal';
  const s = SOURCES.find(x => x.value === o.source);
  if (s) return s.value;
  if (o.signal_id || o.auto_created) return 'Sourced from signal';
  return o.source ? 'Uploaded from CRM' : 'Manually added';
};
export const sourceStyle = (v: string) => SOURCES.find(s => s.value === v)?.badge ?? 'bg-slate-600 text-white';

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
  if (/web search|in the news|news|linkedin|public|signal/i.test(s)) return 'Sourced from signal';
  if (/upload|crm|import|agency/i.test(s)) return 'Uploaded from CRM';
  return 'Manually added';
};
export const CONTACT_SOURCE_MEANING: Record<SourceValue, string> = {
  'Manually added': 'Added by a team member with “Add contact”.',
  'Uploaded from CRM': 'From a bulk upload (CRM export or personal contacts).',
  'Sourced from signal': 'Found by the radar: web search, news articles or LinkedIn search.',
};
