// Records the tokens and cost of each Claude call in Supabase (table ai_usage) for client billing.
import { createClient } from '@supabase/supabase-js';
import { usageRow, type UsageLike } from '../src/lib/aiPricing.ts';

const db = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;
let warned = false;

export async function recordUsage(res: { model: string; usage?: UsageLike }, activity: string, detail?: string) {
  if (!db) return;
  const { error } = await db.from('ai_usage').insert({ ...usageRow(res.model, res.usage, activity, detail), source: 'collector' });
  if (error && !warned) { warned = true; console.log(`(usage not recorded: ${error.message.slice(0, 120)})`); }
}
