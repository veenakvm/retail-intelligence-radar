// Finds one person's public LinkedIn profile link with a web search limited to linkedin.com (LinkedIn itself is never read).
import Anthropic from '@anthropic-ai/sdk';
import { recordUsage } from './usage.ts';

/** One person: search, then a single JSON line back. Returns a profile link or ''. */
export async function lookUpLinkedIn(client: Anthropic, MODEL: string, name: string, title: string, company: string): Promise<{ url: string; confidence: string; location: string }> {
  const t = { name, title, company };
  const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content:
    `Find the LinkedIn profile of ${t.name}${t.title ? `, ${t.title}` : ''}, at ${t.company}. Search linkedin.com for their name with the company.\n` +
    `Only accept a profile whose name matches and whose headline or experience shows ${t.company} (current or recent). ` +
    `If several people match and you cannot tell which, or none match, answer none.\n` +
    `End your reply with one line of JSON and nothing after it: {"url": "https://www.linkedin.com/in/...", "location": "city, country shown on the profile, or empty", "confidence": "high" | "medium" | "none"}` }];
  for (let turn = 0; turn < 3; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 2000,
      ...FALLBACK,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2, allowed_domains: ['linkedin.com'] }],
      messages,
    });
    await recordUsage(res, 'LinkedIn profile search', t.name + ' · ' + t.company);
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const text = res.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('');
    const m = text.match(/\{[^{}]*"url"[^{}]*\}\s*$/);
    if (!m) return { url: '', confidence: 'none', location: '' };
    try {
      const j = JSON.parse(m[0]) as { url?: string; confidence?: string; location?: string };
      const ok = /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i.test(j.url ?? '') && ['high', 'medium'].includes(j.confidence ?? '');
      return ok ? { url: j.url!.replace(/\/$/, '').replace(/^https:\/\/[a-z]{2,3}\.linkedin/i, 'https://www.linkedin'), confidence: j.confidence!, location: (j.location ?? '').trim().slice(0, 120) } : { url: '', confidence: 'none', location: '' };
    } catch { return { url: '', confidence: 'none', location: '' }; }
  }
  return { url: '', confidence: 'none', location: '' };
}

