// Scoring parameters and weights (edited in the Radar under Admin › Scoring parameters).
// The AI rates each parameter 0-10; the score is the weighted average of the parameters it could rate.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Parameter { name: string; description: string; weight: number }

/** Used until migration 012 is run, and if the table is empty. */
export const DEFAULT_PARAMETERS: Parameter[] = [
  { name: 'Technology change', description: 'An explicit new app, website, e-commerce platform, ERP, POS or AI programme', weight: 20 },
  { name: 'Specific named event', description: 'A named, specific event at the company (not a vague plan or market commentary)', weight: 10 },
  { name: 'Scale of the change', description: 'Number of stores, markets or users affected; size of the funding round or deal', weight: 10 },
  { name: 'Builds its own software', description: 'In-house engineering that builds and releases its own apps, website or store systems', weight: 15 },
  { name: 'Company size', description: 'Inside the ICP size band (about 200+ employees; larger for enterprise retailers)', weight: 10 },
  { name: 'Retail division fit', description: 'A focus retail division (fashion, jewellery, beauty, electronics, quick commerce and others)', weight: 10 },
  { name: 'India or USA presence', description: 'Operates or has a technology team in India or the USA', weight: 5 },
  { name: 'Hiring for QA', description: 'Open roles for QA, SDET, test automation or quality engineering', weight: 10 },
  { name: 'Recency', description: 'How recent the news or change is', weight: 10 },
];

export async function loadParameters(db: SupabaseClient): Promise<Parameter[]> {
  const { data, error } = await db.from('scoring_parameters').select('name, description, weight').eq('active', true).gt('weight', 0).order('sort_order');
  return !error && data?.length ? data as Parameter[] : DEFAULT_PARAMETERS;
}

/** Text for the AI: the parameters to rate. */
export const parameterGuide = (params: Parameter[]) =>
  params.map(p => `  - "${p.name}" (weight ${p.weight}): ${p.description}`).join('\n');

/** Ratings ({ name: 0-10 }) → 0-100, over the parameters that were rated. */
export function weightedScore(ratings: Record<string, number | null | undefined>, params: Parameter[]): number | null {
  let total = 0, weights = 0;
  for (const p of params) {
    const r = ratings[p.name];
    if (typeof r !== 'number' || !Number.isFinite(r)) continue;
    total += p.weight * Math.max(0, Math.min(10, r)) / 10;
    weights += p.weight;
  }
  return weights ? Math.round(100 * total / weights) : null;
}

/** The AI returns ratings as a list; keep only known parameters with numeric ratings. */
export const ratingsFromList = (list: { parameter: string; rating: number | null }[] | undefined, params: Parameter[]) =>
  Object.fromEntries((list ?? []).filter(x => params.some(p => p.name === x.parameter) && typeof x.rating === 'number').map(x => [x.parameter, Math.max(0, Math.min(10, Math.round(x.rating!)))]));
