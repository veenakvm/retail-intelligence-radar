// Anthropic list prices in USD per million tokens (first-party API, December 2026).
// Shared by the collector, the Edge Functions and the Usage & cost page.
export const AI_PRICES: { match: string; input: number; output: number; cacheRead: number; cacheWrite: number }[] = [
  { match: 'haiku-5-5', input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  { match: 'sonnet-5-5', input: 2.00, output: 10.00, cacheRead: 0.10, cacheWrite: 2.50 },
  { match: 'sonnet-5', input: 2.00, output: 10.00, cacheRead: 0.20, cacheWrite: 2.50 },
  { match: 'opus-5-5', input: 4.00, output: 20.00, cacheRead: 0.20, cacheWrite: 5.00 },
  { match: 'opus-4-8', input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
];
/** USD per web search. */
export const WEB_SEARCH_USD = 0.01;

export interface UsageLike {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
}

export function usageRow(model: string, u: UsageLike | undefined, activity: string, detail?: string) {
  const p = AI_PRICES.find(x => model.includes(x.match)) ?? AI_PRICES[1];
  const input = u?.input_tokens ?? 0, output = u?.output_tokens ?? 0;
  const cacheRead = u?.cache_read_input_tokens ?? 0, cacheWrite = u?.cache_creation_input_tokens ?? 0;
  const searches = u?.server_tool_use?.web_search_requests ?? 0;
  const cost = (input * p.input + output * p.output + cacheRead * p.cacheRead + cacheWrite * p.cacheWrite) / 1e6 + searches * WEB_SEARCH_USD;
  return {
    activity, detail: detail ? detail.slice(0, 200) : null, model,
    input_tokens: input, output_tokens: output, cache_read_tokens: cacheRead, cache_write_tokens: cacheWrite,
    web_searches: searches, cost_usd: Math.round(cost * 1e6) / 1e6,
  };
}
