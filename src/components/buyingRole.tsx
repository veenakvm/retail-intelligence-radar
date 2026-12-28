// Buying committee: each contact's role (set by hand, else from the job title) and, per account,
// which of the roles we already have someone for.
import { Linkedin } from 'lucide-react';
import { usePlaybook } from '../lib/playbookStore';
import { ROLE_BADGE, buyingRoleOf, type Playbook } from '../lib/icpPlaybook';
import type { Contact } from '../lib/types';

type C = Pick<Contact, 'role'> & { buying_role?: string; full_name?: string; do_not_contact?: boolean };

export const roleName = (key: string, pb: Playbook) => pb.roles.find(r => r.key === key)?.name ?? '';

/** Small coloured badge with the contact's buying role; "(from title)" when not set by hand. */
export function RoleBadge({ contact, className = '' }: { contact: C; className?: string }) {
  const pb = usePlaybook();
  const key = buyingRoleOf(contact, pb);
  if (!key) return <span className={`text-[10px] text-gray-400 ${className}`} title="No buying role matched the job title. Set it on the contact.">Role not set</span>;
  const r = pb.roles.find(x => x.key === key);
  return <span className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${ROLE_BADGE[key] ?? 'bg-gray-100 text-gray-700'} ${className}`}
    title={`${r?.name}: ${r?.does}.${contact.buying_role ? '' : ' Worked out from the job title; change it on the contact.'}`}>{r?.name ?? key}</span>;
}

/** Select for the contact form: blank = from the job title. */
export function RoleSelect({ value, title, onChange }: { value: string; title: string; onChange: (v: string) => void }) {
  const pb = usePlaybook();
  const guess = buyingRoleOf({ role: title }, pb);
  return (
    <select className="field" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">From the job title{guess ? `: ${roleName(guess, pb)}` : ' (none matched)'}</option>
      {pb.roles.map(r => <option key={r.key} value={r.key}>{r.name}: {r.does}</option>)}
    </select>
  );
}

/** The buying roles for one account: who we have for each, and a LinkedIn search for the gaps. */
export function BuyingCommittee({ contacts, company }: { contacts: C[]; company: string }) {
  const pb = usePlaybook();
  const people = contacts.filter(c => !c.do_not_contact);
  const by = (key: string) => people.filter(c => buyingRoleOf(c, pb) === key);
  const covered = pb.roles.filter(r => by(r.key).length).length;
  const search = (titles: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${titles.split(/[,;/]/)[0].replace(/\(.*?\)/g, '').trim()} ${company}`)}`;
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2"><b className="text-xs">Buying committee</b>
        <span className="text-[11px] text-gray-500">{covered} of {pb.roles.length} roles covered</span></div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {pb.roles.map(r => {
          const who = by(r.key);
          return (
            <div key={r.key} className={`rounded-lg px-2 py-1.5 text-[11px] ${who.length ? 'bg-[#f8fafc]' : 'border border-dashed border-line'}`} title={`${r.does}. Typical titles: ${r.titles}`}>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${ROLE_BADGE[r.key] ?? 'bg-gray-100'}`}>{r.name}</span>{' '}
              {who.length ? <span className="text-gray-700">{who.map(c => c.full_name).join(', ')}</span>
                : r.match ? <a className="inline-flex items-center gap-0.5 text-brand-600 hover:underline" href={search(r.titles)} target="_blank" rel="noreferrer"><Linkedin className="h-3 w-3" /> Find</a>
                : <span className="text-gray-400">Mark by hand if you meet one</span>}
            </div>);
        })}
      </div>
    </div>
  );
}
