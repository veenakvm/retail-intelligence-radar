import { DEFAULT_PARAMETERS, parameterGuide, ratingsFromList, weightedScore, type Parameter } from './scoring.ts';
import Anthropic from '@anthropic-ai/sdk';
import { recordUsage } from './usage.ts';
import { z } from 'zod';
import { SERVICE_LINES, SERVICE_LINE_NAMES } from '../src/lib/serviceLines.ts';

// Scoring is high-volume sorting and tagging, so it runs on the low-cost Haiku model by default.
// Override with the CLASSIFY_MODEL repository variable (e.g. claude-sonnet-5-5).
export const MODEL = process.env.CLASSIFY_MODEL || 'claude-haiku-5-5';
// Server-side refusal fallback is not available on Haiku; only send it for models that support it.
const SUPPORTS_FALLBACK = !/haiku/.test(MODEL);
const BATCH_SIZE = 20;
const CONCURRENCY = 3;

export interface ArticleToClassify {
  id: string;
  title: string;
  publisher: string;
  snippet: string;
  source_type: string;
  published_at: string | null;
}

const SECTORS = ['Jewellery', 'Fashion & Apparel', 'Grocery & Supermarkets', 'Quick Commerce', 'Beauty & Cosmetics', 'E-commerce & D2C', 'Marketplaces', 'Electronics', 'Home & Furniture', 'Pharmacy & Health', 'Food & Restaurants', 'Consumer Goods & FMCG', 'Department Stores & Value Retail', 'Sports, Toys & Lifestyle', 'Travel & Ticketing', 'Logistics & Delivery', 'Other'] as const;
const SIGNALS = ['Investment', 'Expansion', 'Technology', 'Acquisition', 'Other'] as const;

const Classification = z.object({
  index: z.number().int(),
  relevant: z.boolean(),
  company: z.string(),
  country: z.enum(['India', 'USA', 'Other']),
  sector: z.enum(SECTORS),
  signal_type: z.enum(SIGNALS),
  summary: z.string(),
  business_implication: z.string(),
  qa_angle: z.string(),
  fit_area: z.enum(['None', ...SERVICE_LINE_NAMES] as [string, ...string[]]),
  fit_score: z.number().int().min(0).max(100),
  score_reason: z.string(),
  score_improvement: z.string(),
  investor: z.string(),
  amount: z.number().nullable(),
  currency: z.string(),
  deal_status: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  people: z.array(z.object({ name: z.string(), title: z.string() })),
  ratings: z.array(z.object({ parameter: z.string(), rating: z.number().nullable() })).optional(),
});
export type Classification = z.infer<typeof Classification> & { param_ratings?: Record<string, number> | null };
const Result = z.object({ results: z.array(Classification) });

// JSON schema for structured outputs (kept in sync with the zod schema above).
const str = { type: 'string' } as const;
const RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['results'],
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['index', 'relevant', 'company', 'country', 'sector', 'signal_type', 'summary', 'business_implication', 'qa_angle',
          'fit_area', 'fit_score', 'score_reason', 'score_improvement', 'investor', 'amount', 'currency', 'deal_status', 'confidence', 'people', 'ratings'],
        properties: {
          index: { type: 'integer' },
          relevant: { type: 'boolean' },
          company: str,
          country: { type: 'string', enum: ['India', 'USA', 'Other'] },
          sector: { type: 'string', enum: [...SECTORS] },
          signal_type: { type: 'string', enum: [...SIGNALS] },
          summary: str,
          business_implication: str,
          qa_angle: str,
          fit_area: { type: 'string', enum: [...SERVICE_LINE_NAMES, 'None'] },
          fit_score: { type: 'integer' },
          score_reason: str,
          score_improvement: str,
          investor: str,
          amount: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          currency: str,
          deal_status: str,
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          ratings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['parameter', 'rating'], properties: { parameter: str, rating: { anyOf: [{ type: 'integer' }, { type: 'null' }] } } } },
          people: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'title'], properties: { name: str, title: str } } },
        },
      },
    },
  },
};

// Stable system prompt (cached across requests).
let SYSTEM_BASE = `You classify retail-industry news for a business-development team at AlgoShack, an AI autonomous quality engineering company (test automation, API and performance testing, omnichannel and e-commerce QA, AI quality engineering, integration and regression testing).

The team tracks investment, expansion, acquisition and technology signals from retail companies in India and the USA, in these sectors: ${SECTORS.slice(0, -1).join(', ')}.

For each article, using only the headline, snippet and publisher you are given:
- relevant: true only if the article reports a specific event at a named retail or consumer-brand company in India or the USA that fits one of the four signal types. Opinion pieces, stock-price moves, listicles, store-closure-only news, non-retail companies and duplicates of generic market reports are not relevant.
- company: the main company the event is about; "" if unclear.
- summary: one short factual sentence (under 30 words) stating only what the article reports.
- business_implication: one sentence on what the event may require operationally (systems, rollouts, integrations). This is an inference; phrase it with "may" or "could".
- qa_angle: one sentence naming the specific software quality-engineering or testing need this event creates for the company, e.g. "New mobile app and storefront launch: every release needs regression across web, Android and iOS", "Moving to a new order-management platform: integration and regression testing across stores and online", "Hiring QA automation engineers: a capacity gap in testing". Qualifying events: a new app, website, storefront or platform; replatforming or migration; POS, OMS, ERP or omnichannel rollouts; quick-commerce or new-city launches that change the app; festive or peak-sale readiness; a new CTO, VP Engineering or Head of QE; AI or digital-transformation programmes; DevOps or cloud migration; QA hiring; app outages or customer complaints about the app; acquisitions that merge platforms. "" when the event has no clear software or QA consequence: store openings, funding, revenue or market expansion with no technology mentioned do NOT qualify on their own.
- fit_area: the single best-matching AlgoShack service line from this list, or "None" if not relevant:
${SERVICE_LINES.map(l => `  - ${l.name}: ${l.summary} Typical signals: ${l.signals.join('; ')}.`).join('\n')}
- ratings: for a relevant article, rate each scoring parameter listed at the end 0-10 from the text (10 = strongly present); use null when the text says nothing about it. [] if not relevant.
- fit_score: 0-100 overall, capped at 29 when qa_angle is ""; it is recalculated from your ratings with the team's weights, so make the ratings carefully. 0 if not relevant.
- score_reason: one short sentence naming the 2-3 factors that most drove the score, both positive and negative, e.g. "Named jewellery chain announcing 50 stores (POS and inventory rollout likely); no technology partner mentioned." "" if not relevant.
- score_improvement: one short sentence, written as an action for the business-development team, saying what evidence or step would raise the score or strengthen the lead, e.g. "Confirm which POS/ERP platform they use and whether a vendor has been selected; identify the CIO or head of retail technology." Be specific to this event. "" if not relevant.
- investor, amount, currency, deal_status: only when stated in the text; otherwise "" (or null for amount). Never estimate amounts. amount is the number in the stated currency's units (e.g. 25000000 for "$25 million", 1500000000 for "Rs 150 crore").
- confidence: how clearly the text supports your classification.
- people: every person at the company the event is about who is NAMED in the headline or snippet, with their job title exactly as stated ("" if no title is given). Only real names written in the text; never guess or complete a name; leave out journalists, analysts and people from other companies. [] if none.

Articles may be in Indian languages (Hindi, Tamil, Kannada and others). Always write company, summary, business_implication and fit_area in English; keep company names in their usual English spelling.

Return one result per article, using the article's index.`;

let SYSTEM = SYSTEM_BASE;
let PARAMS: Parameter[] = DEFAULT_PARAMETERS;
/** Use the team's scoring parameters for this run. */
export function useParameters(params: Parameter[]) {
  PARAMS = params;
  SYSTEM = `${SYSTEM_BASE}\n\nScoring parameters to rate (name, weight, meaning):\n${parameterGuide(params)}`;
}
useParameters(DEFAULT_PARAMETERS);

let client: Anthropic | null = null;

async function classifyBatch(batch: ArticleToClassify[]): Promise<Map<string, Classification>> {
  client ??= new Anthropic();
  const lines = batch.map((a, i) =>
    `<article index="${i}">\n<headline>${a.title}</headline>\n<publisher>${a.publisher}</publisher>\n<source>${a.source_type}</source>\n<published>${a.published_at ?? 'unknown'}</published>\n<snippet>${(a.snippet || '(none)').slice(0, 400)}</snippet>\n</article>`
  ).join('\n');

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    ...(SUPPORTS_FALLBACK ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    output_config: { effort: 'low', format: { type: 'json_schema', schema: RESULT_SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `Classify these ${batch.length} articles.\n\n${lines}` }],
  });
    await recordUsage(response, 'News scanning and scoring', `${batch.length} articles`);

  if (response.stop_reason === 'refusal') throw new Error('Model declined this batch');
  if (response.stop_reason === 'max_tokens') throw new Error('Response cut off (max_tokens)');
  const text = response.content.find(b => b.type === 'text');
  if (!text || text.type !== 'text') throw new Error('No text in response');
  const parsed = Result.parse(JSON.parse(text.text));

  const out = new Map<string, Classification>();
  for (const r of parsed.results) {
    const article = batch[r.index];
    if (!article) continue;
    const ratings = ratingsFromList(r.ratings, PARAMS);
    const weighted = r.relevant ? weightedScore(ratings, PARAMS) : 0;
    // QA/QE-specific: news with no software or testing consequence stays Low (29 or below) and never enters the pipeline automatically.
    const raw = weighted ?? Math.max(0, Math.min(100, r.fit_score));
    const qaAngle = r.relevant ? r.qa_angle.trim() : '';
    out.set(article.id, { ...r, qa_angle: qaAngle, ratings: undefined, param_ratings: r.relevant && Object.keys(ratings).length ? ratings : null, fit_score: qaAngle ? raw : Math.min(raw, 29) } as Classification);
  }
  return out;
}

/** Classifies articles in batches of 10, a few batches at a time. Failed batches are reported and retried next run. */
export async function classifyAll(articles: ArticleToClassify[]) {
  const batches: ArticleToClassify[][] = [];
  for (let i = 0; i < articles.length; i += BATCH_SIZE) batches.push(articles.slice(i, i + BATCH_SIZE));

  const results = new Map<string, Classification>();
  const errors: string[] = [];
  let next = 0;
  async function worker() {
    while (next < batches.length) {
      const batch = batches[next++];
      try {
        for (const [id, c] of await classifyBatch(batch)) results.set(id, c);
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw e;
        if (e instanceof Anthropic.APIError && /credit balance is too low/i.test(e.message)) {
          throw new Error('Anthropic account is out of credit: add credit at console.anthropic.com → Billing. Articles were saved and will be classified on the next run.');
        }
        errors.push(e instanceof Anthropic.APIError ? `API ${e.status}: ${e.message}` : (e as Error).message);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { results, errors };
}
