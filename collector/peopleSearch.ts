// Web search for the key people at an account (shared by find-icp-people and the model test).
import Anthropic from '@anthropic-ai/sdk';
import { recordUsage } from './usage.ts';
import { icpMatch, whoTheyAre } from '../src/lib/icp.ts';

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Same person written slightly differently (e.g. "Lisamadhukar" / "Lisa Mukhedkar"). */
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const words = (s: string) => norm(s.replace(/\(.*?\)/g, ' ').replace(/['"‘’“”]/g, ' ')).split(' ').filter(Boolean);
export const samePerson = (x: string, y: string): boolean => {
  const a = norm(x).replace(/ /g, ''), b = norm(y).replace(/ /g, '');
  if (a === b || (Math.min(a.length, b.length) >= 6 && lev(a, b) <= Math.max(2, Math.floor(Math.min(a.length, b.length) / 5)))) return true;
  // A name with another spelling in brackets ("Lee Jin-hee (Jinhee Lee)").
  const inner = (s: string) => s.match(/\((.*?)\)/)?.[1];
  for (const [u, v] of [[x, y], [y, x]]) { const i = inner(u); if (i && samePerson(i, v)) return true; }
  const p = words(x), q = words(y);
  if (p.length < 2 || q.length < 2) return false;
  // Name order swapped ("Kim Hwan" / "Hwan Kim").
  if ([...p].sort().join(' ') === [...q].sort().join(' ')) return true;
  const [s, l] = p.length <= q.length ? [p, q] : [q, p];
  if (s[s.length - 1] !== l[l.length - 1]) return false;
  // Same surname, shortened first name ("Mahen Patil" / "Mahendra Patil").
  if (s.length === 2 && l.length === 2 && s[0].length >= 4 && (l[0].startsWith(s[0]) || s[0].startsWith(l[0]))) return true;
  // Same long surname and every word of the shorter name in the longer ("G.R. Ananthapadmanabhan" / "G. R. 'Anand' Ananthapadmanabhan").
  return s[s.length - 1].length >= 8 && s.every((w) => l.includes(w));
};

const ROLES = `1. Decision maker: CTO, CIO, Chief Digital Officer, Chief Engineering Officer, Chief Product and Technology Officer; in India also Co-founder & CTO or President – Technology.
2. Engineering buyer: SVP / VP / Head / Director of Engineering, Software Engineering or Platform Engineering.
3. QA buyer: VP / Head / Director of Quality Engineering, QA, Testing or Test Automation; Head of Testing CoE.
4. Champion: QA Manager, Test Automation Manager, Quality Engineering Manager, QA or Test Architect, SDET Lead, Engineering Productivity leader.`;

export interface Person { name: string; title: string; url: string; source: string; confidence: string; location: string }

const inCountry = (loc: string, country: string) => !loc.trim() || new RegExp(`\\b${country}\\b`, 'i').test(loc) ||
  (/^india$/i.test(country) && /\b(bengaluru|bangalore|mumbai|delhi|gurugram|gurgaon|noida|hyderabad|chennai|pune|kolkata|ahmedabad)\b/i.test(loc));

/** country: only people based there (e.g. 'India'); '' for anywhere. */
export async function searchPeople(client: Anthropic, MODEL: string, company: string, hint: string, activity = 'Key people search (web search)', country = ''): Promise<Person[]> {
  const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `List the people at ${company} (${hint}) who would decide on, buy or champion software test automation and quality engineering.\n` +
    `Search the web: the company's own website (leadership, management, about us, team pages), annual reports, press releases, news interviews, conference speaker pages, and LinkedIn.\n` +
    `Roles to look for, most important first:\n${ROLES}\n` +
    (country ? `Only people based in ${country}: for a global company, look for its ${country} business, ${country} technology or capability centre (GCC) or ${country} office, and leave out people based in other countries. If no one based in ${country} can be found, return an empty list.\n` : '') +
    `If the company has no technology or engineering leader you can find (common at small retailers), also give its founder, CEO, managing director or head of IT, so the sales team has someone to ask for an introduction.\n` +
    `Rules: only living people who work at ${company} now: confirm it from a source dated in the last 2 years, and leave out anyone reported as deceased, retired or moved to another company (search for this when a source is older). Not a different company with a similar name. copy names and titles as written; ` +
    `leave out sales, marketing, finance, HR, legal and store-operations roles; never guess or invent a name. ` +
    `For each person give "linkedin" (their LinkedIn profile link if you saw one, else ""), "location" (city and country where they are based, as the source shows, else "") and "source" (the page where you found them). At most 5 people, most important first.\n` +
    `End your reply with one line of JSON and nothing after it: {"people": [{"name": "...", "title": "...", "linkedin": "", "location": "", "source": "https://...", "confidence": "high" | "medium"}]}` }];
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 5000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }],
      messages,
    });
    await recordUsage(res, activity, company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    if (process.env.DEBUG) console.log(`  [debug ${company}] ${text.slice(-500).replace(/\n/g, ' ')}`);
    const at = text.search(/\{\s*"people"/);
    if (at < 0) return [];
    try {
      const j = JSON.parse(text.slice(at).replace(/```\s*$/, '').trim()) as { people?: { name: string; title: string; linkedin?: string; location?: string; source?: string; confidence: string }[] };
      return (j.people ?? [])
        .filter(p => !country || inCountry(p.location ?? '', country))
        .filter(p => p.name?.trim().split(/\s+/).length >= 2 && ['high', 'medium'].includes(p.confidence) && /^https?:\/\//.test(p.source ?? ''))
        .filter(p => icpMatch(p.title).fit !== 'not' || whoTheyAre(p.title).label.startsWith('Leadership') || /\b(head|director|vp|chief)\b.*\b(it|information technology)\b/i.test(p.title))
        .map(p => {
          const li = /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i.test(p.linkedin ?? '') ? p.linkedin!.replace(/\/$/, '').replace(/^https:\/\/[a-z]{2,3}\.linkedin/i, 'https://www.linkedin') : '';
          return { name: p.name.trim(), title: (p.title ?? '').trim(), url: li, source: p.source!, confidence: p.confidence, location: (p.location ?? '').trim().slice(0, 120) };
        });
    } catch { return []; }
  }
  return [];
}
