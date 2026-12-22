import { Check, Star, X } from 'lucide-react';
import { whoTheyAre } from '../lib/icp';
import { PRIORITIES, isGcc, priorityFor, scoreAccount } from '../lib/icpPlaybook';
import { getPlaybook } from '../lib/playbookStore';
import type { Opportunity } from '../lib/types';

type WithContacts = Opportunity & { contacts?: { role: string; do_not_contact?: boolean }[] };

/** Live account score out of 100 from the Scoring tab's criteria (research evidence + buyer and champion from the current contacts), and its priority. */
export function icpOf(o: WithContacts) {
  const pb = getPlaybook();
  const ranks = (o.contacts ?? []).filter(c => !c.do_not_contact).map(c => whoTheyAre(c.role).rank);
  const live = scoreAccount(o, ranks, pb);
  const p = priorityFor(live.score, pb);
  return { ...live, gcc: isGcc(o), tier: p ? { name: p.name, badge: p.badge, icon: p.icon, meaning: p.meaning(pb.thresholds) } : null };
}
export const priorityName = (o: WithContacts) => icpOf(o).tier?.name;
export const tierRank = (o: WithContacts) => { const t = icpOf(o).tier; return t ? PRIORITIES.findIndex(x => x.name === t.name) : PRIORITIES.length; };

export function TierBadge({ o, withScore = true }: { o: WithContacts; withScore?: boolean }) {
  const { score, tier } = icpOf(o);
  if (!tier) return <span className="rounded-full bg-gray-50 px-1.5 py-0.5 text-[10px] font-semibold text-gray-400" title="QA research not done yet">Not scored</span>;
  return <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${tier.badge}`} title={tier.meaning}>{tier.icon} {tier.name}{withScore ? ` · ${score}` : ''}</span>;
}

/** Open QA roles, from the account lookup (count, titles and where), or the older Yes / No. */
export function QaHiring({ o }: { o: Opportunity }) {
  const detail = o.intel?.qa_hiring, yes = o.icp_breakdown?.qa_hiring_now?.met ?? (o.hiring_qa === 'Yes' ? true : o.hiring_qa === 'No' ? false : null);
  if (yes == null && !detail) return <span className="text-[11px] text-gray-400">Not checked</span>;
  return <div className="text-[11px]"><span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${yes ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{yes ? 'Hiring' : 'No open roles'}</span>
    {detail && <p className="mt-0.5 line-clamp-2 text-gray-600" title={detail}>{detail}</p>}</div>;
}

export function Category({ o }: { o: Opportunity }) {
  if (!o.vertical) return null;
  return <div className="text-[11px] text-gray-500"><b className="font-semibold text-gray-600">{o.vertical}</b>{o.subcategory ? ` · ${o.subcategory}` : ''}</div>;
}

/** Sales' own rating of the account, 1-5 stars (click the same star again to clear). */
export function Stars({ value, onChange, size = 'h-3.5 w-3.5' }: { value?: number | null; onChange?: (v: number | null) => void; size?: string }) {
  return (
    <span className="inline-flex" role={onChange ? 'radiogroup' : undefined} aria-label="Sales rating">
      {[1, 2, 3, 4, 5].map(n => {
        const on = (value ?? 0) >= n;
        const icon = <Star className={`${size} ${on ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />;
        return onChange
          ? <button key={n} type="button" className="p-0.5" onClick={e => { e.stopPropagation(); onChange(value === n ? null : n); }} aria-label={`${n} of 5`} aria-checked={value === n} role="radio">{icon}</button>
          : <span key={n} className="p-0.5">{icon}</span>;
      })}
    </span>
  );
}

/** The QA/QE intelligence on an account: why now, QA hiring, app quality, tech landscape, launches, and the score with evidence. */
export function QaIntelSection({ o, onRate }: { o: WithContacts; onRate: (patch: Partial<Opportunity>, msg: string) => void }) {
  const icp = icpOf(o), { score, tier } = icp;
  const row = (label: string, value?: string) => value ? <div><div className="label">{label}</div><p className="whitespace-pre-line text-xs text-gray-700">{value}</p></div> : null;
  return (
    <section className="mb-4 space-y-3 rounded-xl border-2 border-brand-100 bg-brand-50/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-bold">QA / QE intelligence</h3>
        <TierBadge o={o} />
        <span className="ml-auto flex items-center gap-1 text-[11px] text-gray-600">Sales rating <Stars value={o.sales_rating} onChange={v => onRate({ sales_rating: v }, v ? `Sales rating ${v} of 5` : 'Sales rating cleared')} /></span>
      </div>
      <input className="field py-1 text-xs" defaultValue={o.sales_rating_note ?? ''} key={o.id + (o.sales_rating_note ?? '')}
        placeholder="Why this rating? (e.g. known contact, past conversation, CRM history)"
        onBlur={e => { if (e.target.value !== (o.sales_rating_note ?? '')) onRate({ sales_rating_note: e.target.value }, 'Rating note saved'); }} />
      {o.vertical && <div className="text-xs"><span className="label inline">Category: </span><b>{o.vertical}</b>{o.subcategory ? ` · ${o.subcategory}` : ''}</div>}
      <div>
        <div className="label">Why they may need QA now</div>
        <p className={`text-xs ${o.qa_reason ? 'font-medium text-gray-800' : 'text-amber-700'}`}>{o.qa_reason || (o.qa_checked_at ? 'No QA-relevant evidence found in public sources. Validate before outreach.' : 'Not researched yet: use “Look up again” below.')}</p>
      </div>
      {row('Platforms and products launched (last 12 months)', o.qe_launches)}
      {row('Technology landscape', o.tech_landscape)}
      {row('Release cadence', o.release_cadence)}
      {row('Funding / acquisitions', o.funding)}
      {(o.intel?.qa_hiring || o.hiring_qa) && <div><div className="label">QA hiring</div><QaHiring o={o} /></div>}
      {row('App quality in public (app stores, outages)', o.intel?.app_quality)}
      {row('Who tests today, and with what', o.intel?.test_setup)}
      {o.icp_breakdown && (
        <details className="rounded-lg bg-white p-2 text-[11px]" open>
          <summary className="cursor-pointer font-semibold">Score {score}/100 ({icp.points} of {icp.max} points checked){tier ? ` · ${tier.name}: ${tier.meaning}` : ''}{icp.gcc ? ' · GCC scorecard' : ''}</summary>
          <ul className="mt-2 space-y-1.5">
            {icp.items.map(({ c, met, evidence }) => (
              <li key={c.key} className="flex gap-1.5">{met ? <Check className="mt-0.5 h-3 w-3 shrink-0 text-teal-600" /> : <X className={`mt-0.5 h-3 w-3 shrink-0 ${met === null ? 'text-gray-200' : 'text-gray-400'}`} />}
                <span><b>{c.label}</b> ({met ? c.points : 0}/{c.points}){c.exclusive ? <span className="ml-1 rounded bg-violet-50 px-1 text-[9px] font-semibold text-violet-700">not in LinkedIn / Apollo</span> : null}
                  <span className="text-gray-500"> · {met === null ? 'not checked yet: “Look up again” checks it' : c.check !== 'research' ? 'from the contacts on this account' : evidence}</span></span></li>))}
          </ul>
        </details>
      )}
    </section>
  );
}
