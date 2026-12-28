// Supabase Edge Function: drafts persona-based outreach for one account and contact: email + 4 follow-ups,
// LinkedIn, call script and objection handling, from the account research and the team's ICP playbook (Scoring tab).
// serviceLines.ts, algoqa.ts and icpPlaybook.ts are copied next to this file from src/lib by the deploy workflow.
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { usageRow } from './aiPricing.ts';
import { EMAIL_SEQUENCE, OUTPUT_SCHEMA, prepare, type OutreachBody } from './prompt.ts';

const MODEL = Deno.env.get('CLAUDE_MODEL') || 'claude-sonnet-5-5';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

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

  let body: OutreachBody;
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

  const { data: pbRow } = await db.from('playbook_settings').select('data').eq('id', 1).maybeSingle();
  const { SYS, facts, divisionNote, service, personaNote, roleNote, contact, persona, line, packMessage } = prepare(signal, opportunity, body, pbRow?.data);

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
        content: packMessage,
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
