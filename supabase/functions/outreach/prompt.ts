// The outreach prompt: system instructions, output schema and the facts for one account and contact.
// Used by the outreach function (index.ts).
import { SERVICE_LINES, toServiceLine } from './serviceLines.ts';
import { ALGOQA_SUMMARY, EMAIL_SEQUENCE, PROOF_POINTS, RETAIL_BROCHURE, WHY_ALGOSHACK, valueFor } from './algoqa.ts';
import { mergePlaybook, personaKeyForTitle, type Playbook } from './icpPlaybook.ts';

export { EMAIL_SEQUENCE };
export type OutreachBody = { signal_id?: string; opportunity_id?: string; contact?: { name?: string; role?: string }; persona?: string; buying_role?: string; tone?: string; sequence_step?: number };

export const SYSTEM = (pb: Playbook) => `You write B2B sales outreach for AlgoShack that a busy engineering or quality leader actually answers. Present AlgoShack as an AI autonomous quality engineering company (never a testing vendor or QA services firm). AlgoShack sells algoQA, an AI-augmented autonomous quality engineering platform, on its own (algoQA SaaS) or together with AlgoShack quality engineers (SaSo). The rep reviews and sends what you write.

How to represent AlgoShack and algoQA (from AlgoShack's Target ICP deck; follow it exactly):
${ALGOQA_SUMMARY}
Why AlgoShack: ${WHY_ALGOSHACK.join('; ')}.
Always name the offer as "the algoQA platform + AlgoShack quality engineers" (or algoQA SaaS for a team that wants full control). Never call it outsourcing, manual testing, a testing vendor, a "tool" or "QA services"; never promise guaranteed savings or outcomes; never name countries for the delivery team ("an onshore and offshore team"); never anything that sounds like lock-in.

Pain points and how algoQA helps (pick the ONE that the account's evidence supports best):
${pb.pains.map(p => `- ${p.pain}: looks like "${p.looks_like}"; impact: ${p.impact}; algoQA: ${p.help}`).join('\n')}

Proof you may use (AlgoShack's own published results; always "up to" for results; at most one per message; no other AlgoShack numbers, client names or claims; the only other numbers allowed are the industry facts below and a rough sum worked out from the account's own facts):
${[...new Set([...pb.proof.map(p => p.text), ...PROOF_POINTS])].map(p => `- ${p}`).join('\n')}

Say / avoid:
${pb.say.map(x => `- Say: ${x.say}. Avoid: ${x.avoid}.`).join('\n')}

Industry facts you may quote (with the source in a few words, e.g. "Baymard found…"; no other industry numbers):
${(pb.facts ?? []).map(f => `- ${f.text}`).join('\n') || '- (none)'}

${RETAIL_BROCHURE}

Free offers for Email 3 (use the first unless the account facts make another fit better; never promise anything not listed):
${(pb.offers ?? []).map(o => `- ${o.text}`).join('\n') || '- A 20-minute look at one of their journeys'}

What makes it work (follow strictly). Every email is written TO THIS PERSONA, about THEIR numbers, and gives them a reason to buy from AlgoShack.

EMAIL 1 has exactly these parts, each its own short paragraph (1-2 sentences):
1. Greeting: "Hi [first name],"
2. Introduction: who is writing and why AlgoShack is worth their time, in one sentence with a credential, e.g. "I'm [Your name] from AlgoShack, an AI autonomous quality engineering company. With the algoQA platform and our quality engineers, we help teams move from manual testing and brittle scripts to AI-augmented, autonomous quality engineering, and we automate testing for 20+ digital-commerce brands."
3. Why I'm reaching out: the specific, dated fact about THEM from the account facts (QA hiring, a launch or replatforming, app complaints or outages, a new tech leader, sale events), said plainly: "I'm writing because [Company] [fact]." If the account facts are thin, use their vertical's typical trigger and say less, but never invent a fact about them.
4. The stat: ONE striking industry number from the facts list, tied to what it means for this persona's KPI (see "Cares about"): a CTO or Budget Holder: revenue at risk and cost of quality; a VP or Head of Engineering: release speed; a QA head or manager: regression days, script maintenance, defect leakage. Where their facts allow, add a rough sum framed as a question ("3 days of regression before each weekly release is about 150 engineer-days a year: does that match?"). Never invent their numbers.
5. What AlgoShack offers: the persona's core message (from "Core message" in the contact notes) in your own words, made concrete with two or three things from the deck's value proposition for that exact problem (tests generated from their requirements and reviewed by engineers; regression that runs what each change touches; scripts that heal themselves; their Selenium, Playwright, Cypress or Appium suite stays in their framework; the algoQA platform + AlgoShack quality engineers working with their team; start where they are: manual, scripted or early AI), with TWO AlgoShack numbers from the proof list: one result ("saves up to 80% of testing and test-maintenance cost", or the 200,000 test cases / 3,000,000 steps, or 64,000+ test cases against a 1,500-case manual plan) and the retail case study ("a leading online beauty retailer reached 95% automation coverage and 6x ROI").
6. The ask, matched to the buying role and answerable in a word: "Worth 20 minutes to see it on your checkout journey?"
7. Sign-off "Regards," then [Your name], AlgoShack · algoshack.com, then one opt-out line: "If this isn't on your radar, just say so and I won't follow up."

FOLLOW-UPS (emails 2-4) open with a one-line reminder of who you are ("Following up on my note about [their fact]"), then a NEW stat or fact, a NEW benefit and a NEW proof point each time, never "just checking in".
LINKEDIN: the connection note says who you are and why them in one line; the message after they accept gives the stat and the offer briefly.

Style: plain, warm, confident English for an Indian or US engineering leader. Short sentences. No buzzwords ("synergy", "leverage", "cutting-edge", "revolutionise", "game-changer", "hope this finds you well"), no exclamation marks, no emojis, no bullet lists in Email 1.
Subject: 4-7 words naming their KPI or their fact, e.g. "[Company] app: regression before sale week"; never "AlgoShack", "demo" or "QA services".
Use the contact's first name if given, otherwise [First name].
Limits: first email 130-180 words; follow-ups 35-80 words, each with a NEW angle (never "just checking in"); LinkedIn connection note under 280 characters; LinkedIn follow-up under 450 characters; voicemail under 50 words.
Phone conversation: a realistic cold call of 14-20 turns that ends in a booked meeting. The rep's lines are under 40 words, natural and spoken (not email language). Stages in order: Opener (name, the dated fact about them, a permission question), Permission, Discovery (2-3 open questions with the prospect's likely answers, mirroring their words), Insight (the pain those answers point to for this persona), Value (how algoQA with our engineers removes it, one proof point), Objection (the prospect's most likely pushback for this persona and buying role, handled with acknowledge-question-reframe), Close (ask for a 30-minute session on one of their journeys with two specific time options), Next steps (confirm who else should join and what you will send). The prospect sounds like a busy, slightly sceptical engineering leader, not a pushover.`;

const STR = { type: 'string' };
export const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['angle', 'hook', 'persona_kpi', 'pain', 'linkedin_connection', 'linkedin_followup', 'email_subject', 'email_body', 'followups', 'call_conversation', 'voicemail', 'objections'],
  properties: {
    angle: { type: 'string', description: 'One sentence: the fact about them, the pain it suggests for this persona, and why algoQA now.' },
    hook: { type: 'string', description: 'The fact or industry number Email 1 opens with, and its source.' },
    persona_kpi: { type: 'string', description: 'The KPI this persona is measured on that the emails speak to.' },
    pain: { type: 'string', description: 'The pain point chosen, from the list.' },
    linkedin_connection: STR,
    linkedin_followup: STR,
    email_subject: STR,
    email_body: STR,
    followups: { type: 'array', description: 'Exactly 3 follow-up emails in the same thread (emails 2, 3 and 4): day 3 a new pain angle + a yes/no question; day 8 THE OFFER: a free, specific thing worth replying for (the Email 3 offer, named, with what they get and how fast), tied to a retail challenge from the brochure that fits them, plus the beauty-retailer case study numbers (6x ROI, 95% coverage), and a line saying the two-page retail brochure is attached; end with a yes/no question to start it (e.g. "Shall I run it on your checkout this week?"); day 15 a polite close that asks who else owns this.',
      items: { type: 'object', additionalProperties: false, required: ['day', 'subject', 'body'], properties: { day: { type: 'integer' }, subject: STR, body: STR } } },
    call_conversation: { type: 'array', description: 'The phone conversation, turn by turn, from the opener to the booked meeting.',
      items: { type: 'object', additionalProperties: false, required: ['stage', 'speaker', 'line'], properties: {
        stage: { type: 'string', enum: ['Opener', 'Permission', 'Discovery', 'Insight', 'Value', 'Objection', 'Close', 'Next steps'] },
        speaker: { type: 'string', enum: ['You', 'Prospect'] }, line: STR } } },
    voicemail: STR,
    objections: { type: 'array', description: '4 objections and replies that turn each into a path to a booked call: "Not now / no budget", "We already have a solution, in-house automation or a vendor", "Send me more information", and the most likely objection for this persona.',
      items: { type: 'object', additionalProperties: false, required: ['says', 'reply'], properties: { says: STR, reply: STR } } },
  },
};

/** The account research (Pipeline → account) as facts for the prompt. */
export function accountFacts(o: Record<string, unknown> | null): string[] {
  if (!o) return [];
  const intel = (o.intel ?? {}) as Record<string, string>;
  const met = Object.entries((o.icp_breakdown ?? {}) as Record<string, { met: boolean; evidence: string }>).filter(([, v]) => v.met && v.evidence).map(([, v]) => v.evidence).slice(0, 6);
  return [
    o.vertical && `Vertical: ${o.vertical}${o.subcategory ? ` · ${o.subcategory}` : ''}${o.segment ? ` · ${o.segment}` : ''}`,
    o.qa_reason && `Why they may need QA now (from research): ${o.qa_reason}`,
    intel.qa_hiring && `QA hiring: ${intel.qa_hiring}`,
    intel.app_quality && `App quality in public: ${intel.app_quality}`,
    intel.test_setup && `Who tests today: ${intel.test_setup}`,
    o.qe_launches && `Launches (last 12 months): ${o.qe_launches}`,
    o.release_cadence && `Release cadence: ${o.release_cadence}`,
    o.tech_landscape && `Technology: ${String(o.tech_landscape).slice(0, 500)}`,
    o.funding && `Funding / acquisitions: ${o.funding}`,
    (o.employee_size || o.annual_revenue) && `Size: ${o.employee_size ?? ''} ${o.annual_revenue ?? ''}`.trim(),
    met.length && `Evidence found: ${met.join(' | ')}`,
  ].filter(Boolean) as string[];
}


/** Everything the prompts need for one account and contact. */
export function prepare(signal: Record<string, unknown> | null, opportunity: Record<string, unknown> | null, body: OutreachBody, pbData: unknown) {
  const fitLabel = (signal?.fit_area as string) || (opportunity?.fit as string) || '';
  const line = toServiceLine(fitLabel) ?? null;
  const facts = [
    `Company: ${signal?.company ?? opportunity?.company ?? 'unknown'}`,
    signal && `Market: ${signal.country ?? ''}; sector: ${signal.sector ?? ''}; signal type: ${signal.signal_type ?? ''}`,
    signal && `Headline: ${signal.title}`,
    signal?.summary && `Summary: ${signal.summary}`,
    signal?.published_at && `Published: ${String(signal.published_at).slice(0, 10)} by ${signal.publisher ?? ''}`,
    signal?.business_implication && `Possible implication (AI inference): ${signal.business_implication}`,
    signal?.score_reason && `Why this is a lead (AI inference): ${signal.score_reason}`,
    signal?.score_improvement && `What would strengthen the lead: ${signal.score_improvement}`,
    opportunity && `Opportunity trigger noted by the team: ${opportunity.trigger}`,
    ...accountFacts(opportunity),
    opportunity?.notes && `Team notes: ${String(opportunity.notes).slice(0, 1200)}`,
  ].filter(Boolean).join('\n');
  const service = line
    ? `Service line to lead with: ${line.name}. ${line.summary} It covers: ${line.covers.join('; ')}. Good discovery questions: ${line.questions.join(' ')}`
    : `Choose the most fitting of these service lines: ${SERVICE_LINES.map(l => `${l.name} (${l.summary})`).join('; ')}`;
  // The retail division's typical pain, how algoQA helps and a good question (from the AlgoShack deck).
  const sectorToDivision: Record<string, string> = { 'Jewellery': 'Jewellery', 'Fashion & Apparel': 'Fashion and apparel', 'Beauty & Cosmetics': 'Beauty and care', 'Electronics': 'Electronics', 'Grocery & Supermarkets': 'Quick commerce', 'Quick Commerce': 'Quick commerce', 'E-commerce & D2C': 'Marketplaces', 'Marketplaces': 'Marketplaces', 'Home & Furniture': 'Home and furniture', 'Pharmacy & Health': 'Pharmacy', 'Food & Restaurants': 'Food delivery', 'Consumer Goods & FMCG': 'Consumer goods', 'Department Stores & Value Retail': 'Fashion and apparel', 'Sports, Toys & Lifestyle': 'Consumer goods', 'Travel & Ticketing': 'Travel and tickets', 'Logistics & Delivery': 'Logistics apps' };
  const division = (opportunity?.retail_division as string) || sectorToDivision[(signal?.sector as string) ?? ''] || '';
  const value = valueFor(division);
  const divisionNote = value
    ? `Retail division: ${value.division}. Typical pain: ${value.pain} How algoQA helps: ${value.help} Outcome for them: ${value.outcome} A natural opening line: "${value.opener}" A good question: "${value.question}"`
    : 'Retail division: not known; pick the most likely from the signal.';
  const contact = body.contact?.name
    ? `Contact: ${body.contact.name}${body.contact.role ? `, ${body.contact.role}` : ''}.`
    : 'Contact: not known; use [First name] and write for the most likely owner (e.g. head of retail technology, CIO or head of e-commerce).';

  // The team's playbook (Scoring tab) and the contact's persona.
  const pb = mergePlaybook(pbData as Partial<Playbook> | null);
  const persona = pb.personas.find(p => p.key === body.persona) ?? pb.personas.find(p => p.key === personaKeyForTitle(body.contact?.role)) ?? pb.personas[0];
  const vertical = pb.verticals.find(v => v.name === opportunity?.vertical);
  const personaNote = `Persona: ${persona.name}. Typical titles: ${persona.titles}. Cares about: ${persona.cares}. Core message (say it in your own words): "${persona.message}" Focus on: ${persona.focus}.`
  // The contact's place in the buying committee (Scoring tab): shapes the ask and the angle.
  const brole = (pb.roles ?? []).find(r => r.key === body.buying_role);
  const roleNote = brole ? `\nBuying role: ${brole.name} (${brole.does}). Cares about: ${brole.cares}. How to engage: ${brole.approach} Match the ask to this role: a Budget Holder gets a business case and a sponsor ask; a Decision-Maker a scoped pilot; a QA manager or architect (Influencer) or an Operational User a hands-on working session; other Influencers and End-Users a discovery question; a Gatekeeper security and deployment facts; a Blocker reassurance that their work stays.` : '';
    + (vertical ? `\nVertical: ${vertical.name}. Typical triggers: ${vertical.triggers}.` : '');
  const SYS = SYSTEM(pb);
  const packMessage = `Draft the full outreach pack for this account and contact: LinkedIn, the first email and 3 follow-ups (4 emails in all), a full phone conversation that books a meeting, and objection handling.\n\n<signal>\n${facts}\n</signal>\n\n<division>\n${divisionNote}\n</division>\n\n<service>\n${service}\n</service>\n\n<persona>\n${personaNote}${roleNote}\n</persona>\n\n<contact>\n${contact}\n</contact>${body.tone ? `\n\nTone requested by the rep: ${String(body.tone).slice(0, 200)}` : ''}`;
  return { SYS, facts, divisionNote, service, personaNote, roleNote, contact, persona, line, packMessage };
}
