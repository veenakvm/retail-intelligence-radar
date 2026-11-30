// Ideal customer profile: who to look for at a target account, and when a signal becomes a lead.
// Shared by the web app, the collector and the Apollo function. Edit to match how the team sells.

// Source: AlgoShack Target ICP, USA and India (25 October 2026), RetailTech and Digital Commerce.

/** Target titles, most important first (also used for Apollo searches). */
export const ICP_TITLES = [
  'Chief Technology Officer',
  'Chief Information Officer',
  'Chief Digital Officer',
  'Chief Engineering Officer',
  'VP Engineering',
  'Head of Engineering',
  'Head of Platform Engineering',
  'VP Quality Engineering',
  'Head of Quality Engineering',
  'Director of QA',
  'Director of Test Automation',
  'QA Manager',
  'Test Automation Manager',
  'Test Architect',
];

/** The 5-6 people to find at every account (ICP section 11), in order. */
export const ICP_SLOTS = [
  { slot: 1, role: 'Economic buyer', who: 'CTO, CIO or Chief Digital Officer (India: Co-founder & CTO, President – Technology)', search: ['CTO', 'CIO', 'Chief Digital Officer'] },
  { slot: 2, role: 'Primary buyer', who: 'VP / Head of Engineering or Platform Engineering', search: ['VP Engineering', 'Head of Engineering'] },
  { slot: 3, role: 'QA buyer', who: 'VP / Head of Quality Engineering or QA', search: ['Head of Quality Engineering', 'VP Quality Engineering'] },
  { slot: 4, role: 'QA buyer', who: 'Director of QA or Test Automation', search: ['Director of QA', 'Director Test Automation'] },
  { slot: 5, role: 'Technical champion', who: 'QA or test-automation manager, test architect, SDET lead', search: ['QA Manager', 'Test Architect', 'SDET Lead'] },
  { slot: 6, role: 'Champion', who: 'Engineering productivity leader', search: ['Engineering Productivity'] },
] as const;

export type IcpFit = 'full' | 'partial' | 'not' | 'unknown';
export interface IcpMatch { fit: IcpFit; role: string; slot: number | null }

const has = (t: string, re: RegExp) => re.test(t);
const SENIOR = /\b(s|e)?vp\b|vice president|\bhead\b|\bchief\b/;
const QA = /\b(qa|quality|testing|test|tests|sdet|v ?& ?v|verification)\b/;
const ENG = /\b(engineering|software|platform|technology|tech|r ?& ?d|digital|application development|product engineering)\b/;
const NOT_TARGET = /\b(infrastructure|security|data|analytics|sales|marketing|finance|financial|cfo|ceo|coo|chro|hr|human resources|people|operations|investor|partnerships?|compliance|audit|merchandis\w*|supply chain|store operations|category|procurement|legal|assistant|intern)\b/;
const FOUNDER_CTO = /founder.*\b(cto|chief technology)|\b(cto|chief technology).*founder/;

/**
 * Where a job title sits in AlgoShack's ICP for retail and digital commerce
 * (decision makers, target titles and contact qualification, ICP sections 5, 6, 9 and 11).
 */
export function icpMatch(title: string | null | undefined): IcpMatch {
  const t = ` ${(title ?? '').toLowerCase().replace(/[–—,/|()]/g, ' ').replace(/\s+/g, ' ')} `;
  if (!t.trim()) return { fit: 'unknown', role: 'Title not known', slot: null };
  if (has(t, FOUNDER_CTO)) return { fit: 'full', role: 'Economic buyer', slot: 1 };
  if (has(t, NOT_TARGET) && !has(t, QA)) return { fit: 'not', role: 'Not a target role', slot: null };
  if (has(t, /\b(cto|cio|cdo|cpto|ctpo|cdto|cdio|cito)\b|\bchief\b[^.;]*?\b(technology|information|digital|engineering)\b[^.;]*?\bofficer\b|president\b.*\b(technology|tech|engineering)|(india|technology|tech) (technology )?cent(re|er) head|\bcentre head\b|\bcenter head\b|site leader/))
    return { fit: 'full', role: 'Economic buyer', slot: 1 };
  if (has(t, QA)) {
    if (has(t, /\bavp\b|associate director|senior manager/)) return { fit: 'partial', role: 'One level down', slot: 5 };
    if (has(t, SENIOR)) return { fit: 'full', role: 'QA buyer', slot: 3 };
    if (has(t, /\bdirector\b/)) return { fit: 'full', role: 'QA buyer', slot: 4 };
    if (has(t, /architect|\blead\b|manager/)) return { fit: 'full', role: 'Technical champion', slot: 5 };
    return { fit: 'not', role: 'Individual contributor', slot: null };
  }
  if (has(t, /(engineering|developer) productivity/)) return { fit: 'full', role: 'Champion', slot: 6 };
  if (has(t, ENG)) {
    if (has(t, /\bavp\b|associate director|senior manager|engineering manager|architect/)) return { fit: 'partial', role: 'One level down', slot: null };
    if (has(t, SENIOR) || has(t, /\bdirector\b|general manager|\bdgm\b/)) return { fit: 'full', role: 'Primary buyer', slot: 2 };
    return { fit: 'not', role: 'Individual contributor', slot: null };
  }
  return { fit: 'not', role: 'Not a target role', slot: null };
}

/** Apollo seniority filters used alongside the titles. */
export const ICP_SENIORITIES = ['c_suite', 'vp', 'head', 'director'];

/** Signals at or above this fit score become pipeline opportunities automatically. */
export const AUTO_PIPELINE_MIN_FIT = 80;

/** Most opportunities created automatically per collector run. */
export const AUTO_PIPELINE_MAX_PER_RUN = 15;

export interface WhoTheyAre { label: string; tone: 'buyer' | 'champion' | 'maybe' | 'other'; rank: number }

/** Plain-language label for the sales team: what this person is to us, and how to use them. */
export function whoTheyAre(title: string | null | undefined): WhoTheyAre {
  const m = icpMatch(title);
  const t = (title ?? '').toLowerCase();
  if (m.fit === 'full') {
    if (m.slot === 1) return { label: 'Decision maker', tone: 'buyer', rank: 1 };
    if (m.slot === 2) return { label: 'Engineering buyer', tone: 'buyer', rank: 2 };
    if (m.slot === 3 || m.slot === 4) return { label: 'QA buyer', tone: 'buyer', rank: m.slot };
    if (m.slot === 5) return { label: 'Champion: best first contact', tone: 'champion', rank: 5 };
    return { label: 'Champion', tone: 'champion', rank: 6 };
  }
  if (m.fit === 'partial') return { label: 'Possible fit: one level down', tone: 'maybe', rank: 7 };
  if (m.fit === 'unknown') return { label: 'Check their title', tone: 'other', rank: 10 };
  if (/founder|\bceo\b|chief executive|managing director|\bowner\b|chairman|\bpresident\b|\bcoo\b|chief operating/.test(t))
    return { label: 'Leadership: ask for an intro to the tech head', tone: 'other', rank: 8 };
  return { label: 'Other contact: can introduce you', tone: 'other', rank: 9 };
}

/** Pipeline priority from the fit score: 51+ High, 30–50 Medium, 29 and below Low. */
export function priorityForScore(score: number | null | undefined): 'High' | 'Medium' | 'Low' {
  const s = score ?? 0;
  return s >= 51 ? 'High' : s >= 30 ? 'Medium' : 'Low';
}
