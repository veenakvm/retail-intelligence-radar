// Supabase Edge Function: drafts persona-based outreach for one account and contact: email + 4 follow-ups,
// LinkedIn, call script and objection handling, from the account research and the team's ICP playbook (Scoring tab).
// serviceLines.ts, algoqa.ts and icpPlaybook.ts are copied next to this file from src/lib by the deploy workflow.
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { usageRow } from './aiPricing.ts';
import { SERVICE_LINES, toServiceLine } from './serviceLines.ts';
import { ALGOQA_SUMMARY, EMAIL_SEQUENCE, PROOF_POINTS, RETAIL_BROCHURE, valueFor } from './algoqa.ts';
import { mergePlaybook, personaKeyForTitle, type Playbook } from './icpPlaybook.ts';

const MODEL = Deno.env.get('CLAUDE_MODEL') || 'claude-sonnet-5-5';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = (pb: Playbook) => `You write B2B sales outreach for AlgoShack that a busy engineering or quality leader actually answers. AlgoShack sells algoQA, an AI-augmented autonomous quality engineering platform, on its own (algoQA SaaS) or together with AlgoShack quality engineers (SaSo). The rep reviews and sends what you write.

What algoQA is: ${ALGOQA_SUMMARY}

Pain points and how algoQA helps (pick the ONE that the account's evidence supports best):
${pb.pains.map(p => `- ${p.pain}: looks like "${p.looks_like}"; impact: ${p.impact}; algoQA: ${p.help}`).join('\n')}

Proof you may use (AlgoShack's own published results; always "up to" for results; at most one per message; no other AlgoShack numbers, client names or claims; the only other numbers allowed are the industry facts below and a rough sum worked out from the account's own facts):
${[...pb.proof.map(p => p.text), ...PROOF_POINTS].map(p => `- ${p}`).join('\n')}

Say / avoid:
${pb.say.map(x => `- Say: ${x.say}. Avoid: ${x.avoid}.`).join('\n')}

Industry facts you may quote (with the source in a few words, e.g. "Baymard found…"; no other industry numbers):
${(pb.facts ?? []).map(f => `- ${f.text}`).join('\n') || '- (none)'}

${RETAIL_BROCHURE}

Free offers for Email 3 (use the first unless the account facts make another fit better; never promise anything not listed):
${(pb.offers ?? []).map(o => `- ${o.text}`).join('\n') || '- A 20-minute look at one of their journeys'}

What makes it work (follow strictly). Every email is written TO THIS PERSONA about THEIR numbers, not a description of the company:
1. HOOK (first line): one specific, dated fact about THEM from the account facts (QA hiring, app-store complaints or outages, a launch or replatforming, a new tech leader, release cadence). If the account facts are thin, open with ONE striking industry number from the list above tied to their business ("Baymard found 17% of shoppers who abandon checkout do so because the site errored. For a sale-driven app like [Company]'s…"). Never open with AlgoShack, never "I came across your company", never summarise what the company does: they know.
2. HURT (for this persona): what the hook usually costs the KPI THIS persona is measured on (see "Cares about"): a CTO or Budget Holder: revenue at risk and cost of quality; a VP or Head of Engineering: release speed and engineers waiting on regression; a QA head or manager: regression days, script maintenance, defect leakage; a GCC head: scope with the same team. Where the facts allow, give a rough sum framed as a question, not a claim ("If regression takes 3 days before each weekly release, that is roughly 150 engineer-days a year: does that match what you see?"). Never invent their numbers.
3. HELP (specific): one concrete thing AlgoShack offers that removes that hurt (e.g. algoQA writes and self-heals the tests from your app, runs only the tests a change affects, your Selenium or Playwright scripts stay, our quality engineers sit with your team), plus ONE AlgoShack number from the proof list with "up to".
4. ASK: one easy question matched to the buying role, answerable in a word ("Worth 20 minutes to see it on your checkout journey?"). No calendar links in the first email.
5. Make it worth reading: one idea they did not know or had not quantified. Each follow-up uses a DIFFERENT hook (another fact or industry number), a different hurt and a different proof point; email 3 makes the free offer with the brochure (see the follow-up rules).
6. Plain, warm, specific English for an Indian or US engineering leader. Short sentences, short paragraphs (1-2 sentences). No buzzwords ("synergy", "leverage", "cutting-edge", "revolutionise", "game-changer", "hope this finds you well"), no exclamation marks, no emojis, no bullet lists in the first email.
7. Subject: 3-6 words naming their KPI or their fact (e.g. "[Company]: regression before sale week", "3 days of regression?"); never "AlgoShack", "demo" or "QA services".
8. Sign-off "Regards," then [Your name], AlgoShack · algoshack.com. Use the contact's first name if given, otherwise [First name]. One short opt-out line at the end of the first email ("If this isn't on your radar, just say so and I won't follow up.").
Limits: first email 70-120 words; follow-ups 35-80 words, each with a NEW angle (never "just checking in"); LinkedIn connection note under 280 characters; LinkedIn follow-up under 450 characters; voicemail under 50 words.
Phone conversation: a realistic cold call of 14-20 turns that ends in a booked meeting. The rep's lines are under 40 words, natural and spoken (not email language). Stages in order: Opener (name, the dated fact about them, a permission question), Permission, Discovery (2-3 open questions with the prospect's likely answers, mirroring their words), Insight (the pain those answers point to for this persona), Value (how algoQA with our engineers removes it, one proof point), Objection (the prospect's most likely pushback for this persona and buying role, handled with acknowledge-question-reframe), Close (ask for a 30-minute session on one of their journeys with two specific time options), Next steps (confirm who else should join and what you will send). The prospect sounds like a busy, slightly sceptical engineering leader, not a pushover.`;

const STR = { type: 'string' };
const OUTPUT_SCHEMA = {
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
function accountFacts(o: Record<string, unknown> | null): string[] {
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const publicKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || req.headers.get('apikey') || '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, publicKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: userData } = await db.auth.getUser();
  if (!userData.user) return json({ error: 'Sign in first.' }, 401);

  let body: { signal_id?: string; opportunity_id?: string; contact?: { name?: string; role?: string }; persona?: string; buying_role?: string; tone?: string; sequence_step?: number };
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

  // Load the signal (row-level security: team members only) or the opportunity's own trigger.
  let signal: Record<string, unknown> | null = null;
  let opportunity: Record<string, unknown> | null = null;
  if (body.opportunity_id) {
    const { data } = await db.from('opportunities').select('*').eq('id', body.opportunity_id).maybeSingle();
    opportunity = data;
    if (data?.signal_id && !body.signal_id) body.signal_id = data.signal_id as string;
  }
  if (body.signal_id) {
    const { data } = await db.from('signals').select('*').eq('id', body.signal_id).maybeSingle();
    signal = data;
  }
  if (!signal && !opportunity) return json({ error: 'Signal or opportunity not found.' }, 404);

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
  const { data: pbRow } = await db.from('playbook_settings').select('data').eq('id', 1).maybeSingle();
  const pb = mergePlaybook(pbRow?.data);
  const persona = pb.personas.find(p => p.key === body.persona) ?? pb.personas.find(p => p.key === personaKeyForTitle(body.contact?.role)) ?? pb.personas[0];
  const vertical = pb.verticals.find(v => v.name === opportunity?.vertical);
  const personaNote = `Persona: ${persona.name}. Typical titles: ${persona.titles}. Cares about: ${persona.cares}. Core message (say it in your own words): "${persona.message}" Focus on: ${persona.focus}.`
  // The contact's place in the buying committee (Scoring tab): shapes the ask and the angle.
  const brole = (pb.roles ?? []).find(r => r.key === body.buying_role);
  const roleNote = brole ? `\nBuying role: ${brole.name} (${brole.does}). Cares about: ${brole.cares}. How to engage: ${brole.approach} Match the ask to this role: a Budget Holder gets a business case and a sponsor ask; a Decision-Maker a scoped pilot; a QA manager or architect (Influencer) or an Operational User a hands-on working session; other Influencers and End-Users a discovery question; a Gatekeeper security and deployment facts; a Blocker reassurance that their work stays.` : '';
    + (vertical ? `\nVertical: ${vertical.name}. Typical triggers: ${vertical.triggers}.` : '');
  const SYS = SYSTEM(pb);

  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });

  // Email campaign: one email of the 5-step sequence (first email + 4 follow-ups).
  const step = EMAIL_SEQUENCE.find(s => s.step === Number(body.sequence_step));
  if (body.sequence_step != null) {
    if (!step) return json({ error: 'Unknown email step.' }, 400);
    const earlier = EMAIL_SEQUENCE.filter(s => s.step < step.step).map(s => `${s.step}. ${s.name}: ${s.goal}`).join('\n') || 'None: this is the first email.';
    try {
      const response = await client.beta.messages.create({
        model: MODEL, max_tokens: 3000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['subject', 'body'], properties: { subject: { type: 'string' }, body: { type: 'string' } } } } },
        system: SYS,
        messages: [{ role: 'user', content: `Write email ${step.step} of 5 in an email campaign to this person.\n\nThis email: ${step.name} (sent on day ${step.day}). Goal: ${step.goal}\nHow to write it: ${step.guidance}\nLength: ${step.words}.\nEarlier emails in the sequence (already sent, do not repeat their angle or proof point):\n${earlier}\n${step.step > 1 ? 'Write it as a reply in the same thread: subject "Re: " plus a short version of the first subject about them.\n' : ''}\n<signal>\n${facts}\n</signal>\n\n<division>\n${divisionNote}\n</division>\n\n<service>\n${service}\n</service>\n\n<persona>\n${personaNote}${roleNote}\n</persona>\n\n<contact>\n${contact}\n</contact>` }],
      });
      await db.from('ai_usage').insert({ ...usageRow(response.model, response.usage, `Email campaign: email ${step.step}`, String(signal?.company ?? opportunity?.company ?? '')), source: 'app' });
      if (response.stop_reason === 'refusal') return json({ error: 'The AI could not draft this one. Try again.' }, 422);
      const text = response.content.find(b => b.type === 'text');
      if (!text || text.type !== 'text') return json({ error: 'No draft returned.' }, 502);
      return json({ email: { ...JSON.parse(text.text), step: step.step } });
    } catch (e) {
      if (e instanceof Anthropic.APIError && /credit balance is too low/i.test(e.message)) return json({ error: 'The Anthropic account is out of credit: add credit at console.anthropic.com → Billing.' }, 402);
      return json({ error: e instanceof Anthropic.APIError ? `AI error ${e.status}: ${e.message.slice(0, 200)}` : (e as Error).message }, 502);
    }
  }

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
      system: SYS,
      messages: [{
        role: 'user',
        content: `Draft the full outreach pack for this account and contact: LinkedIn, the first email and 3 follow-ups (4 emails in all), a full phone conversation that books a meeting, and objection handling.\n\n<signal>\n${facts}\n</signal>\n\n<division>\n${divisionNote}\n</division>\n\n<service>\n${service}\n</service>\n\n<persona>\n${personaNote}${roleNote}\n</persona>\n\n<contact>\n${contact}\n</contact>${body.tone ? `\n\nTone requested by the rep: ${String(body.tone).slice(0, 200)}` : ''}`,
      }],
    });
    await db.from('ai_usage').insert({ ...usageRow(response.model, response.usage, 'Outreach draft', String(signal?.company ?? opportunity?.company ?? '')), source: 'app' });
    if (response.stop_reason === 'refusal') return json({ error: 'The AI could not draft this one. Try again or write it from the playbook templates.' }, 422);
    const text = response.content.find(b => b.type === 'text');
    if (!text || text.type !== 'text') return json({ error: 'No draft returned.' }, 502);
    return json({ draft: JSON.parse(text.text), service_line: line?.name ?? null, persona: persona.name });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'The AI service is busy. Try again in a minute.' }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'AI is not configured (ANTHROPIC_API_KEY).' }, 500);
    if (e instanceof Anthropic.APIError) {
      // Surface the common account problems in plain words.
      if (/credit balance is too low/i.test(e.message)) {
        return json({ error: 'The Anthropic account is out of credit. An admin needs to add credit at console.anthropic.com → Billing, then try again.' }, 402);
      }
      return json({ error: `AI error ${e.status}: ${e.message.slice(0, 200)}` }, 502);
    }
    return json({ error: 'Unexpected error' }, 500);
  }
});
