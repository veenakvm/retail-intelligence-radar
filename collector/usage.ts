// Records the tokens and cost of each Claude call in Supabase (table ai_usage) for client billing,
// and enforces the monthly AI budget set on the Usage & cost page (billing_settings).
import { createClient } from '@supabase/supabase-js';
import { usageRow, type UsageLike } from '../src/lib/aiPricing.ts';

const db = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;
let warned = false;

/** Budget state for this run: rupees spent this month (with tax and card charges) and the limits. */
let budget: { spentInr: number; capInr: number; searchStopInr: number; inrPerUsd: number } | null = null;
let budgetLoaded = false;

async function loadBudget() {
  if (budgetLoaded) return budget;
  budgetLoaded = true;
  if (!db) return null;
  const { data: s, error } = await db.from('billing_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !s || !Number(s.monthly_cap_inr)) return null;           // not set up, or no cap: no limit
  const ist = new Date(Date.now() + 5.5 * 3600e3);
  const month = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
  const { data: rows } = await db.from('ai_usage_monthly').select('cost_usd').eq('month', month);
  const usd = (rows ?? []).reduce((t, r) => t + Number(r.cost_usd), 0);
  // Rate × (1 + forex charges) × (1 + GST on the AI invoice). Before migration 017, extras_pct held both.
  const inrPerUsd = Number(s.usd_inr) * (1 + Number(s.forex_pct ?? 0) / 100) * (1 + Number(s.extras_pct) / 100);
  const capInr = Number(s.monthly_cap_inr);
  budget = { spentInr: usd * inrPerUsd, capInr, searchStopInr: capInr * Number(s.search_stop_pct) / 100, inrPerUsd };
  console.log(`AI budget this month: ₹${Math.round(budget.spentInr)} of ₹${capInr} (web searches stop at ₹${Math.round(budget.searchStopInr)}; includes tax and card charges)`);
  return budget;
}

/** False once this month's spend reaches the web-search limit (or the full cap for core work). */
export async function budgetAllows(kind: 'search' | 'core'): Promise<boolean> {
  const b = await loadBudget();
  if (!b) return true;
  const ok = b.spentInr < (kind === 'search' ? b.searchStopInr : b.capInr);
  if (!ok) console.log(`Monthly AI budget: ₹${Math.round(b.spentInr)} spent of ₹${b.capInr}; ${kind === 'search' ? 'web searches' : 'AI work'} paused until next month (change it on Usage & cost).`);
  return ok;
}

export async function recordUsage(res: { model: string; usage?: UsageLike }, activity: string, detail?: string) {
  if (!db) return;
  const row = usageRow(res.model, res.usage, activity, detail);
  if (budget) budget.spentInr += row.cost_usd * budget.inrPerUsd;
  const { error } = await db.from('ai_usage').insert({ ...row, source: 'collector' });
  if (error && !warned) { warned = true; console.log(`(usage not recorded: ${error.message.slice(0, 120)})`); }
}
