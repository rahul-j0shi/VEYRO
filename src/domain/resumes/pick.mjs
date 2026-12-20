// Choose a resume variant for a JD by keyword hits. No model call.

function hits(text, keywords) {
  const t = ` ${String(text ?? '').toLowerCase().replace(/\s+/g, ' ')} `;
  let n = 0;
  const matched = [];
  for (const k of keywords ?? []) {
    // Whole words by default; a trailing * keeps it a stem ("scalab*" matches "scalable").
    const raw = String(k).toLowerCase();
    const stem = raw.endsWith('*');
    const kw = (stem ? raw.slice(0, -1) : raw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${kw}${stem ? '' : '(?![a-z0-9])'}`, 'g');
    const c = (t.match(re) ?? []).length;
    if (c) {
      n += Math.min(c, 3);
      matched.push(kw);
    }
  }
  return { n, matched };
}

/**
 * @param {string} jd  JD text (title included helps)
 * @param {{slug: string, keywords: string[], is_default?: number|boolean}[]} variants
 * @returns {{slug: string, scores: Record<string, number>, matched: Record<string, string[]>}}
 */
export function pickVariant(jd, variants) {
  if (!variants.length) throw new Error('no resume variants built yet: run "veyro resume build"');
  const scores = {};
  const matched = {};
  for (const v of variants) {
    const h = hits(jd, v.keywords);
    scores[v.slug] = h.n;
    matched[v.slug] = h.matched;
  }
  const best = [...variants].sort((a, b) => scores[b.slug] - scores[a.slug] || Number(b.is_default) - Number(a.is_default))[0];
  return { slug: best.slug, scores, matched };
}
