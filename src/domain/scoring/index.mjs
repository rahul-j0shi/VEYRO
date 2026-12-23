// A score out of 100 for each job, with its parts and reasons, from what VEYRO knows for free:
// the title against your target roles, the stated years against your band, the JD's skills
// against yours, how fresh the posting is, and what research found about the company.
// Triage (a small model) later adds its own verdict; the queue orders by this score.
import { now, tx } from '../../db/index.mjs';
import { classifyTitle, DEFAULT_TARGETING } from '../targeting/index.mjs';

export const WEIGHTS = Object.freeze({ title: 0.3, experience: 0.2, skills: 0.3, freshness: 0.15, company: 0.05 });

/** Your skills as lowercase terms, from me.yml skills (every list in it). */
export function skillTerms(me = {}) {
  const out = new Set();
  for (const [k, v] of Object.entries(me.skills ?? {})) {
    if (!Array.isArray(v) || k === 'years') continue;
    for (const s of v) {
      const t = String(s).toLowerCase().replace(/\(.*?\)/g, '').trim();
      if (t.length >= 2 && t !== 'ask') out.add(t);
    }
  }
  return [...out];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text, term) => new RegExp(`(^|[^a-z0-9+#])${esc(term)}([^a-z0-9+#]|$)`, 'i').test(text);

function daysOld(listing, at = Date.now()) {
  const d = Date.parse(listing.posted_at ?? listing.first_seen_at ?? '');
  return Number.isFinite(d) ? Math.max(0, (at - d) / 86_400_000) : null;
}

/**
 * @returns {{ total: number, parts: Record<string, number>, reasons: string[] }}
 */
export function scoreListing(listing, { targeting = DEFAULT_TARGETING, skills = [], company = null, at = Date.now() } = {}) {
  const parts = {};
  const reasons = [];

  const t = classifyTitle(listing.title, targeting);
  parts.title = t.verdict === 'KEEP' ? 1 : t.verdict === 'STRETCH' ? 0.6 : 0;
  reasons.push(`title: ${t.reason}`);

  const lo = listing.min_years;
  const hi = listing.max_years;
  const bMin = targeting.bandMin ?? 0;
  const bMax = targeting.bandMax ?? 99;
  if (lo == null && hi == null) { parts.experience = 0.7; reasons.push('years not stated'); }
  else if ((lo ?? 0) <= bMax && (hi ?? lo ?? 0) >= bMin) { parts.experience = 1; reasons.push('years fit your band'); }
  else { parts.experience = 0.2; reasons.push('years outside your band'); }

  const jd = String(listing.jd_text ?? '');
  if (jd.length >= 200 && skills.length) {
    const hits = skills.filter((s) => mentions(jd, s));
    // a JD names 8-15 skills; matching 6 of yours is a strong fit
    parts.skills = Math.min(1, hits.length / 6);
    reasons.push(hits.length ? `skills: ${hits.slice(0, 6).join(', ')}${hits.length > 6 ? ` +${hits.length - 6}` : ''}` : 'none of your skills in the JD');
  } else {
    parts.skills = 0.5;
    reasons.push('JD not read yet');
  }

  const age = daysOld(listing, at);
  parts.freshness = age == null ? 0.5 : age <= 2 ? 1 : age >= 30 ? 0 : 1 - (age - 2) / 28;
  if (age != null) reasons.push(age < 1 ? 'posted today' : `posted ${Math.round(age)} days ago`);

  if (company) {
    const signal = (company.description || company.one_liner) ? 0.7 : 0.5;
    parts.company = company.hiring === 1 ? Math.min(1, signal + 0.2) : signal;
    if (company.matching_roles > 1) { parts.company = Math.min(1, parts.company + 0.2); reasons.push(`${company.matching_roles} matching roles at this company`); }
  } else parts.company = 0.5;

  const total = Math.round(100 * Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * (parts[k] ?? 0), 0));
  return { total, parts, reasons };
}

/** Score every active listing with no score from today (postings age), or whose JD arrived since it was scored. */
export function scoreListings(db, { me = {}, targeting = DEFAULT_TARGETING, connector = null, at = Date.now() } = {}) {
  const skills = skillTerms(me);
  const rows = db.prepare(`SELECT l.*, c.description, c.one_liner, c.hiring,
      (SELECT COUNT(*) FROM listings x WHERE x.company_id = l.company_id AND x.status IN ('seen','fit','maybe')) AS matching_roles
    FROM listings l LEFT JOIN companies c ON c.id = l.company_id
    LEFT JOIN listing_scores s ON s.listing_id = l.id
    WHERE l.status IN ('new','seen','fit','maybe') AND (? IS NULL OR l.connector = ?)
      AND (s.listing_id IS NULL OR substr(s.scored_at, 1, 10) < ? OR (s.had_jd = 0 AND length(COALESCE(l.jd_text, '')) >= 200))`).all(connector, connector, now().slice(0, 10));
  const save = db.prepare(`INSERT INTO listing_scores (listing_id, total, parts_json, reasons, had_jd, scored_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(listing_id) DO UPDATE SET total = excluded.total, parts_json = excluded.parts_json, reasons = excluded.reasons, had_jd = excluded.had_jd, scored_at = excluded.scored_at`);
  const t = now();
  tx(db, () => rows.forEach((r) => {
    const company = r.company_id ? { description: r.description, one_liner: r.one_liner, hiring: r.hiring, matching_roles: r.matching_roles } : null;
    const s = scoreListing(r, { targeting, skills, company, at });
    save.run(r.id, s.total, JSON.stringify(s.parts), s.reasons.join(' · '), String(r.jd_text ?? '').length >= 200 ? 1 : 0, t);
  }));
  return { scored: rows.length };
}
