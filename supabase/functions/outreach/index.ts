// Supabase Edge Function: drafts LinkedIn, email and cold-call outreach for one signal.
// serviceLines.ts is copied next to this file from src/lib by the deploy workflow.
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { usageRow } from './aiPricing.ts';
import { SERVICE_LINES, toServiceLine } from './serviceLines.ts';
import { ALGOQA_SUMMARY, EMAIL_SEQUENCE, PROOF_POINTS, valueFor } from './algoqa.ts';

const MODEL = Deno.env.get('CLAUDE_MODEL') || 'claude-sonnet-5-5';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = `You write first-touch sales outreach for AlgoShack. AlgoShack sells algoQA, an AI-augmented autonomous quality engineering platform, on its own (SaaS) or run together with AlgoShack quality engineers (SaSo). The business-development rep will review and send what you write.

What algoQA is: ${ALGOQA_SUMMARY}

Proof points you may use (AlgoShack's own published results; always say "up to" for results; use at most one per message; no other numbers):
${PROOF_POINTS.map(p => `- ${p}`).join('\n')}

How to write the email (the first email of a campaign and "Draft outreach"), 170-240 words:
1. Opening (2 sentences): their situation, from the signal or account facts provided, and the release or testing pressure it creates for their retail division (what customers see: new collections, offers, app updates, checkout, stores). Never claim facts about them that are not in the facts provided.
2. Bridge (1 sentence): "That is the problem AlgoShack solves. Our platform, algoQA, brings AI-augmented autonomous quality engineering to retail teams:"
3. Three or four bullets, each "**Benefit in plain words:** how algoQA does it, tied to their journeys and a result", chosen for their division, e.g. "**Tests written for you:** ...", "**Only what changed is retested:** ... up to 3x faster", "**Tests that fix themselves:** ... up to 5x less maintenance", "**One view of quality:** every result traced to a requirement, with AI root-cause analysis". Use "•" bullets.
4. Proof (1-2 sentences): up to 99% of defects caught before release, plus 8+ years, 250+ enterprise engagements, #2 among 1,000+ test automation companies (only the proof points listed above).
5. Ask: one easy question offering a 20-minute conversation where you can show algoQA on a journey like theirs, plus the fallback "If someone else leads technology or quality at [company], I would be grateful for an introduction."
6. Sign-off "Regards," then [Your name], [Title], AlgoShack · [Phone] · algoshack.com.
7. A P.S. with a no-strings offer, e.g. a one-page checklist on cutting regression time before a sale launch.
Subject: 3-6 words about them (e.g. "[Company]: faster launches, fewer release surprises"); never "AlgoShack" or "QA services".
- Never call it outsourcing or manual testing services; say "the algoQA platform with our quality engineers" when the team model matters.
- Plain, warm, professional English for an Indian or US retail technology leader. No buzzwords ("synergy", "leverage", "cutting-edge", "revolutionise", "game-changer"), no exclamation marks, no emojis.
- Never invent client names, results, numbers, awards or partnerships beyond the proof points above.
- Use [Your name] for the sender. Use the contact's first name if given, otherwise [First name].
- Limits: LinkedIn connection note under 280 characters; LinkedIn follow-up under 450 characters; call opener under 45 words; voicemail under 50 words. Follow-up emails in a campaign are short (see their own length).
- Facts about the prospect come only from the signal provided. If the signal is thin, keep claims general.
- After the P.S., add one short, polite opt-out line, e.g. "If this isn't relevant, just say so and I won't follow up."`;

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['angle', 'linkedin_connection', 'linkedin_followup', 'email_subject', 'email_body', 'call_opener', 'call_questions', 'voicemail', 'likely_objection', 'objection_reply'],
  properties: {
    angle: { type: 'string', description: 'One sentence: the hook and why it matters to them.' },
    linkedin_connection: { type: 'string' },
    linkedin_followup: { type: 'string' },
    email_subject: { type: 'string' },
    email_body: { type: 'string' },
    call_opener: { type: 'string' },
    call_questions: { type: 'array', items: { type: 'string' } },
    voicemail: { type: 'string' },
    likely_objection: { type: 'string' },
    objection_reply: { type: 'string' },
  },
};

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

  let body: { signal_id?: string; opportunity_id?: string; contact?: { name?: string; role?: string }; tone?: string; sequence_step?: number };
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
        system: SYSTEM,
        messages: [{ role: 'user', content: `Write email ${step.step} of 5 in an email campaign to this person.\n\nThis email: ${step.name} (sent on day ${step.day}). Goal: ${step.goal}\nHow to write it: ${step.guidance}\nLength: ${step.words}.\nEarlier emails in the sequence (already sent, do not repeat their angle or proof point):\n${earlier}\n${step.step > 1 ? 'Write it as a reply in the same thread: subject "Re: " plus a short version of the first subject about them.\n' : ''}\n<signal>\n${facts}\n</signal>\n\n<division>\n${divisionNote}\n</division>\n\n<service>\n${service}\n</service>\n\n<contact>\n${contact}\n</contact>` }],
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
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `Draft outreach for this lead.\n\n<signal>\n${facts}\n</signal>\n\n<division>\n${divisionNote}\n</division>\n\n<service>\n${service}\n</service>\n\n<contact>\n${contact}\n</contact>${body.tone ? `\n\nTone requested by the rep: ${String(body.tone).slice(0, 200)}` : ''}`,
      }],
    });
    await db.from('ai_usage').insert({ ...usageRow(response.model, response.usage, 'Outreach draft', String(signal?.company ?? opportunity?.company ?? '')), source: 'app' });
    if (response.stop_reason === 'refusal') return json({ error: 'The AI could not draft this one. Try again or write it from the playbook templates.' }, 422);
    const text = response.content.find(b => b.type === 'text');
    if (!text || text.type !== 'text') return json({ error: 'No draft returned.' }, 502);
    return json({ draft: JSON.parse(text.text), service_line: line?.name ?? null });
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
