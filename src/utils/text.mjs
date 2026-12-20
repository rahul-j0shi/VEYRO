// Text helpers shared across domains.

/** "Acme Labs Pvt. Ltd." -> "acme labs": the key companies are matched on. */
export function normalizeCompany(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|co|gmbh)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(['senior', 'sr', 'junior', 'jr', 'i', 'ii', 'iii', 'the', 'and', 'of', 'a', 'an', 'for', 'in', 'at', 'remote', 'india', 'hybrid', 'onsite']);

const titleTokens = (title) =>
  new Set(String(title ?? '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').split(' ').filter((t) => t && !STOP_WORDS.has(t)));

/** Two job titles name the same role when 60% of the shorter one's words appear in the other. */
export function similarTitle(a, b) {
  const x = titleTokens(a);
  const y = titleTokens(b);
  if (!x.size || !y.size) return false;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  return inter / Math.min(x.size, y.size) >= 0.6;
}
