import { useState } from 'react';
import { Check, CircleDashed, ExternalLink, Newspaper, Search, UserPlus, Users } from 'lucide-react';
import { ICP_SLOTS, icpMatch, whoTheyAre } from '../lib/icp';
import { cleanLinkedIn, nameFromLinkedIn } from '../lib/linkedin';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { formatDate } from '../lib/format';
import type { Contact, Opportunity } from '../lib/types';
import { ErrorNote, Spinner, useToast } from './ui';

/** How well a job title matches AlgoShack's ICP (retail and digital commerce). */
export function IcpBadge({ title }: { title: string | null | undefined }) {
  if (!title?.trim()) return null;
  const w = whoTheyAre(title);
  const style = { buyer: 'bg-teal-50 text-teal-700', champion: 'bg-sky-50 text-sky-700', maybe: 'bg-amber-50 text-amber-700', other: 'bg-gray-100 text-gray-600' }[w.tone];
  return <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${style}`}>{w.label}</span>;
}

interface NamedPerson { name: string; title: string; linkedin?: string; url: string; headline: string; publisher: string; published_at: string | null }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Executives named in news collected about this company, each with the article it came from. */
export function PeopleInNews({ opp, contacts, onAdded }: { opp: Opportunity; contacts: Contact[]; onAdded: () => void }) {
  const toast = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const { data, error, loading } = useQuery<{ people: { name: string; title: string; linkedin?: string }[] | null; url: string; title: string; publisher: string; published_at: string | null }[]>(() =>
    supabase.from('signals').select('people, url, title, publisher, published_at')
      .ilike('company', opp.company.replace(/[%_\\]/g, ''))
      .not('people', 'is', null)
      .order('published_at', { ascending: false, nullsFirst: false }).limit(40), [opp.company]);

  // One line per person (newest mention first).
  const people: NamedPerson[] = [];
  const seen = new Set<string>();
  for (const s of data ?? []) for (const p of s.people ?? []) {
    const k = norm(p.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    people.push({ name: p.name, title: p.title, linkedin: p.linkedin, url: s.url, headline: s.title, publisher: s.publisher, published_at: s.published_at });
  }
  const rank = (title: string) => whoTheyAre(title).rank;
  people.sort((a, b) => rank(a.title) - rank(b.title));
  const known = new Set(contacts.map(c => norm(c.full_name)));

  const add = async (p: NamedPerson) => {
    const { error: e } = await supabase.from('contacts').insert({
      company: opp.company, opportunity_id: opp.id, full_name: p.name, role: p.title, linkedin_url: p.linkedin ?? '',
      source: `Named in the news (${p.publisher || 'article'}, ${formatDate(p.published_at)})`,
      notes: `${p.headline}\n${p.url}\nEmail and phone not yet found.`,
    });
    if (e) toast('Could not add: ' + e.message);
    else { toast(`${p.name} added to contacts`); setAdded(s => new Set(s).add(norm(p.name))); onAdded(); }
  };

  if (error && /people/.test(error)) return <ErrorNote message="People in the news are not set up yet: run supabase/migrations/007_people_in_news.sql in Supabase." />;
  return (
    <section className="rounded-xl border border-line p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-bold"><Newspaper className="h-3.5 w-3.5 text-brand-500" /> People named in the news</h3>
      {loading ? <Spinner /> : people.length === 0 ? (
        <p className="mt-1 text-[11px] text-gray-500">No one at {opp.company} has been named in the collected news yet. New articles are checked at every data run.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {people.slice(0, 12).map(p => {
            const isKnown = known.has(norm(p.name)) || added.has(norm(p.name));
            return (
              <li key={p.name} className="flex items-start justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5"><b>{p.name}</b>{p.title ? <span className="text-gray-600">· {p.title}</span> : null}<IcpBadge title={p.title} /></div>
                  {p.linkedin && (
                    <a href={p.linkedin} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-[#0a66c2] hover:underline" title="Found by web search: check it is the right person">
                      LinkedIn profile <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  )}
                  <a href={p.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 text-[11px] text-brand-600 hover:underline">
                    <span className="truncate">{p.publisher || 'Source'}, {formatDate(p.published_at)}</span> <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                {isKnown
                  ? <span className="flex shrink-0 items-center gap-1 text-[11px] text-teal-700"><Check className="h-3.5 w-3.5" /> In contacts</span>
                  : <button className="btn shrink-0 py-1 text-[11px]" onClick={() => add(p)}><UserPlus className="h-3.5 w-3.5" /> Add</button>}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1 text-[10px] text-gray-500">Names and titles are as printed in the article. Check the person is still in the role before reaching out.</p>
    </section>
  );
}

/** Paste a LinkedIn profile link; name is suggested from the link, title from the ICP role. */
function QuickAdd({ opp, defaultTitle, onSaved, onCancel }: { opp: Opportunity; defaultTitle: string; onSaved: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!/linkedin\.com\/(in|pub)\//i.test(url)) return setErr('Paste the person’s profile link, e.g. linkedin.com/in/…');
    if (!name.trim()) return setErr('Add their name.');
    setBusy(true);
    const { error } = await supabase.from('contacts').insert({
      company: opp.company, opportunity_id: opp.id, full_name: name.trim(), role: title.trim(),
      linkedin_url: cleanLinkedIn(url), source: 'LinkedIn (added by hand)', notes: 'Email and phone not yet found.',
    });
    setBusy(false);
    if (error) return setErr(error.message);
    toast(`${name.trim()} added to ${opp.company}`); onSaved();
  };
  return (
    <form onSubmit={save} className="mt-1.5 space-y-1.5 rounded-lg border border-teal-200 bg-white p-2">
      <input className="field py-1.5 text-xs" autoFocus value={url} placeholder="Paste LinkedIn profile link (linkedin.com/in/…)"
        onChange={e => { setUrl(e.target.value); if (!name) setName(nameFromLinkedIn(e.target.value)); }} aria-label="LinkedIn profile link" />
      <div className="grid gap-1.5 sm:grid-cols-2">
        <input className="field py-1.5 text-xs" value={name} onChange={e => setName(e.target.value)} placeholder="Full name (check it)" aria-label="Full name" />
        <input className="field py-1.5 text-xs" value={title} onChange={e => setTitle(e.target.value)} placeholder={`Title, e.g. ${defaultTitle}`} aria-label="Title" />
      </div>
      {err && <p className="text-[11px] text-red-600">{err}</p>}
      <div className="flex justify-end gap-1.5">
        <button type="button" className="btn py-1 text-[11px]" onClick={onCancel}>Cancel</button>
        <button className="btn-primary py-1 text-[11px]" disabled={busy}>Add to this opportunity</button>
      </div>
    </form>
  );
}

const g = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

/** One-click searches of public sources for the right person. Nothing is collected automatically. */
export function FindRightPerson({ opp, contacts, onAdded }: { opp: Opportunity; contacts: Contact[]; onAdded: () => void }) {
  const c = opp.company;
  const [addingSlot, setAddingSlot] = useState<number | null>(null);
  const domain = (opp.company_domain || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const links: { label: string; href: string; hint: string }[] = [
    { label: 'Leadership page', href: g(domain ? `site:${domain} (leadership OR management OR "our team")` : `"${c}" leadership team`), hint: 'Company website' },
    { label: 'Annual report', href: g(`"${c}" annual report "key managerial personnel" OR "senior management"`), hint: 'Listed companies name senior management' },
    { label: 'Directors', href: g(`"${c}" board of directors`), hint: 'Directors from registry listings' },
    { label: 'Executives in the news', href: `https://news.google.com/search?q=${encodeURIComponent(`"${c}" (CTO OR CIO OR "chief digital officer" OR "head of technology")`)}`, hint: 'Google News' },
    { label: 'US filings', href: `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(`"${c}"`)}&forms=10-K,DEF%2014A`, hint: 'SEC: officers in 10-K and proxy' },
    { label: 'Switchboard and contact page', href: g(domain ? `site:${domain} contact` : `"${c}" corporate office phone`), hint: 'Ask for the person by name' },
  ];
  const li = (r: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r} ${c}`)}`;
  const found = (slot: number) => contacts.filter(x => icpMatch(x.role).slot === slot && icpMatch(x.role).fit !== 'not');

  return (
    <section className="rounded-xl border-2 border-teal-200 bg-teal-50/30 p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-bold"><Users className="h-3.5 w-3.5 text-brand-500" /> Who to find at {c}: AlgoShack ICP for retail and digital commerce</h3>
      <p className="text-[10px] text-gray-500">Aim for five or six people per account. The technical champion is often the best first contact: they feel the testing pain daily and can bring in the buyer.</p>
      <ol className="mt-1.5 divide-y divide-line rounded-lg border border-line">
        {ICP_SLOTS.map(s => {
          const have = found(s.slot);
          return (
            <li key={s.slot} className="flex flex-wrap items-start gap-2 px-2.5 py-2 text-xs">
              {have.length ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" /> : <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />}
              <div className="min-w-0 flex-1">
                <div><b>{s.role}</b> <span className="text-gray-600">· {s.who}</span></div>
                {have.length > 0 && <div className="text-[11px] text-teal-700">{have.map(x => x.full_name).join(', ')}</div>}
                {addingSlot === s.slot ? (
                  <QuickAdd opp={opp} defaultTitle={s.search[0]} onCancel={() => setAddingSlot(null)} onSaved={() => { setAddingSlot(null); onAdded(); }} />
                ) : (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {have.length === 0 && s.search.map(r => (
                      <a key={r} href={li(r)} target="_blank" rel="noreferrer" className="rounded-full bg-[#eef2f8] px-2 py-0.5 text-[10px] font-semibold text-gray-700 hover:bg-brand-50 hover:text-brand-600">LinkedIn: {r}</a>
                    ))}
                    <button onClick={() => setAddingSlot(s.slot)} className="flex items-center gap-0.5 rounded-full border border-teal-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-teal-700 hover:bg-teal-50">
                      <UserPlus className="h-3 w-3" /> Add from LinkedIn
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 text-[10px] text-gray-500">Not targets: IT infrastructure, security, data, sales, marketing, finance, HR and operations roles, and CEOs or COOs (except founder-CTOs). LinkedIn links open a search you read yourself while signed in; nothing is collected automatically.</p>
      <h4 className="mt-3 flex items-center gap-1.5 text-[11px] font-bold text-gray-700"><Search className="h-3.5 w-3.5 text-brand-500" /> More ways to find them</h4>
      <p className="mt-0.5 text-[11px] text-gray-500">Free public searches for {c}. They open in a new tab; add who you find with “Add manually”.</p>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {links.map(l => (
          <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="rounded-lg border border-line px-2.5 py-1.5 text-xs hover:border-brand-500">
            <span className="flex items-center gap-1 font-semibold text-brand-600">{l.label} <ExternalLink className="h-3 w-3" /></span>
            <span className="text-[10px] text-gray-500">{l.hint}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
