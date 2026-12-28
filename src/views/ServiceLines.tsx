import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ALGOQA_SUMMARY, DIVISION_VALUE, OUTCOMES, PROOF_POINTS } from '../lib/algoqa';
import { supabase } from '../lib/supabase';
import { useQuery } from '../lib/data';
import { SERVICE_LINES } from '../lib/serviceLines';
import { PageHeader } from '../components/ui';
import { ServiceLineDetail } from '../components/serviceLine';

export default function ServiceLines({ openFeed }: { openFeed: (serviceLine: string) => void }) {
  const [division, setDivision] = useState(DIVISION_VALUE[0].division);
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data } = useQuery<{ fit_area: string | null }[]>(() =>
    supabase.from('signals').select('fit_area').eq('relevant', true).gte('published_at', since).limit(5000), []);
  const count = (name: string) => (data ?? []).filter(r => r.fit_area === name).length;

  return (
    <>
      <PageHeader eyebrow="Admin" title="Our product that can help your growth"
        sub="What AlgoShack offers retailers. Every news item in the Radar is matched to one of these, so use this page to know what to pitch and what to ask." />
      <section className="card mb-4 p-5">
        <h2 className="text-lg font-bold text-[#172338]">AlgoShack: AI autonomous quality engineering, with the algoQA platform</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-gray-700">{ALGOQA_SUMMARY}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {OUTCOMES.map(o => (
            <div key={o.label} className="rounded-xl bg-[#f4f7fb] p-3">
              <div className="text-2xl font-bold text-brand-600">{o.value}</div>
              <div className="text-xs text-gray-600">{o.label}</div>
            </div>
          ))}
        </div>
        <details className="mt-3 text-xs text-gray-600"><summary className="cursor-pointer font-semibold text-brand-600">Proof points the team can quote</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{PROOF_POINTS.map(p => <li key={p}>{p}</li>)}</ul>
          <p className="mt-2 text-[11px] text-gray-500">From AlgoShack’s Target ICP deck and retail brochure: say results with “up to”, always say “the algoQA platform + AlgoShack quality engineers”, and do not add other numbers.</p>
        </details>
      </section>

      <section className="card mb-4 p-5">
        <h2 className="text-base font-bold text-[#172338]">How algoQA helps each retail division</h2>
        <p className="mt-0.5 text-xs text-gray-500">Pick the prospect’s division: their typical problem, what algoQA does about it, the result, and a first line and question for outreach.</p>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Retail division">
          {DIVISION_VALUE.map(d => (
            <button key={d.division} role="tab" aria-selected={division === d.division} onClick={() => setDivision(d.division)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${division === d.division ? 'border-navy bg-navy text-white' : 'border-line bg-white text-gray-700 hover:border-navy'}`}>
              {d.division}
            </button>
          ))}
        </div>
        {(() => { const d = DIVISION_VALUE.find(x => x.division === division)!; return (
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-line p-3"><div className="text-[11px] font-bold uppercase tracking-wide text-red-600">Their problem</div><p className="mt-1 text-[13px] text-gray-800">{d.pain}</p></div>
            <div className="rounded-xl border border-line p-3"><div className="text-[11px] font-bold uppercase tracking-wide text-brand-600">What algoQA does</div><p className="mt-1 text-[13px] text-gray-800">{d.help}</p></div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3"><div className="text-[11px] font-bold uppercase tracking-wide text-teal-700">The result for them</div><p className="mt-1 text-[13px] text-gray-800">{d.outcome}</p></div>
            <div className="rounded-xl bg-[#f4f7fb] p-3 md:col-span-2"><div className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Opening line for outreach</div><p className="mt-1 text-[13px] italic text-gray-800">“{d.opener}”</p></div>
            <div className="rounded-xl bg-[#f4f7fb] p-3"><div className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Question to ask</div><p className="mt-1 text-[13px] italic text-gray-800">“{d.question}”</p></div>
          </div>
        ); })()}
      </section>

      <h2 className="mb-2 text-base font-bold text-[#172338]">Service lines</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {SERVICE_LINES.map(line => (
          <article key={line.id} id={line.id} className="card flex flex-col p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold">{line.name}</h2>
              {data && (
                <button className="btn shrink-0" onClick={() => openFeed(line.name)}>
                  {count(line.name)} signals, last 30 days <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <ServiceLineDetail line={line} />
          </article>
        ))}
      </div>
      <p className="mt-4 text-[11px] text-[#6c788a]">
        The AI picks the single best-matching service line for each article from its headline and snippet. Treat it as a starting hypothesis.
      </p>
    </>
  );
}
