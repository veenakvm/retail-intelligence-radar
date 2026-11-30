/** A clean profile address: https://www.linkedin.com/in/<handle> (no tracking parameters). */
export function cleanLinkedIn(url: string): string {
  const u = url.trim();
  if (!u) return '';
  const m = u.match(/linkedin\.com\/(in|pub)\/([^/?#\s]+)/i);
  if (m) return `https://www.linkedin.com/in/${decodeURIComponent(m[2])}`;
  return /^https?:\/\//i.test(u) ? u : `https://${u.replace(/^\/+/, '')}`;
}

/** A best guess at the person's name from a profile address, e.g. /in/priya-sharma-4a1b2c → "Priya Sharma". Check it. */
export function nameFromLinkedIn(url: string): string {
  const m = url.match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i);
  if (!m) return '';
  const parts = decodeURIComponent(m[1]).split(/[-_]+/).filter(Boolean)
    .filter(p => !/\d/.test(p) && !/^[a-f0-9]{5,}$/i.test(p));
  if (parts.length < 2 || parts.length > 5) return '';
  return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
}
