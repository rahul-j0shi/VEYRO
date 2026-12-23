// A page of a board's job cards, judged by code: the title against your roles, the years against your
// band, the pay against the board's floor, and what you already applied to or skipped. A run then
// opens only what's left, and no model reads or writes a verdict for the rest.
import { now, upsertListing, tx } from '../../db/index.mjs';
import { regionOf, yearsInText, ageToDate } from '../../utils/listing.mjs';
import { canonicalUrl, check } from '../applications/tracker.mjs';
import { judge } from './screen.mjs';
import { payMaxInr } from './band.mjs';

const PAY = /₹|\bINR\b|\bLPA\b|\blakhs?\b|\blacs?\b|[$€£]\s?\d/i;
const AGE = /\bago\b|\btoday\b|\byesterday\b|just (?:now|posted)|^\d+\+?\s?(?:h|d|w|mo)$/i;
const PLACE = /\b(remote|on-?site|hybrid|in office|anywhere|worldwide)\b/i;

/** "3 - 6 Years Exp · Remote · ₹20L – ₹30L · 3 days ago" -> { years, salary, posted, location }. */
export function readCardText(text) {
  const out = { min_years: null, max_years: null, salary: null, posted: null, location: null };
  for (const part of String(text ?? '').split('·').map((s) => s.trim()).filter(Boolean)) {
    const y = yearsInText(part);
    if (y.min !== null && out.min_years === null) Object.assign(out, { min_years: y.min, max_years: y.max });
    if (!out.salary && PAY.test(part)) out.salary = part;
    if (!out.posted && AGE.test(part)) out.posted = ageToDate(part);
    if (!out.location && y.min === null && !PAY.test(part) && !AGE.test(part) && (PLACE.test(part) || regionOf(part) === 'india')) out.location = part;
  }
  return out;
}

/** Lines of "ref | title | company | the rest", as the card script prints them. */
export function parseCards(text) {
  return String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const [ref, title, company = '', ...rest] = line.split('|').map((s) => s.trim());
    if (!ref || !title) throw new Error(`line ${i + 1}: expected "ref | title | company | details", got "${line.slice(0, 80)}"`);
    return { ref, title, company, ...readCardText(rest.join(' · ')) };
  });
}

const kindOf = (reason) => (/^title:/.test(reason) ? 'title' : /salary/.test(reason) ? 'pay' : 'years');

/**
 * Judge and store a page of cards.
 * @param {{ connector: string, cards: object[], urlOf: (ref: string) => string, dateOf?: (ref: string) => string|null,
 *   judgeWith: object, runId?: number|null }} o  judgeWith: the options of screen.mjs judge()
 * @returns {{ read: number, new: number, open: object[], skipped: Record<string, number> }}
 */
export function screenCards(db, { connector, cards, urlOf, dateOf = () => null, judgeWith, runId = null }) {
  const out = { read: cards.length, new: 0, open: [], skipped: {} };
  const skip = (why) => { out.skipped[why] = (out.skipped[why] ?? 0) + 1; };
  tx(db, () => {
    for (const c of cards) {
      const url = canonicalUrl(db, urlOf(c.ref));
      const posted = dateOf(c.ref) ?? c.posted;
      const before = db.prepare('SELECT status, skip_reason FROM listings WHERE url = ?').get(url);
      const j = judge({ title: c.title, location: c.location ?? '', salary_text: c.salary ?? '', min_years: c.min_years, max_years: c.max_years }, judgeWith);
      const drop = j.verdict === 'DROP';
      const { id, isNew } = upsertListing(db, {
        connector, url, company_name: c.company || null, title: c.title, location: c.location, region: regionOf(c.location),
        salary_text: c.salary, min_years: c.min_years, max_years: c.max_years, posted_at: posted, status: 'seen',
      }, runId);
      if (isNew) {
        out.new++;
        db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'prefilter', ?, ?, ?)`).run(id, j.verdict, j.reason, now());
      }
      if (before?.status === 'applied') { skip('already applied'); continue; }
      if (before?.status === 'skip') { skip('skipped before'); continue; }
      if (drop) {
        db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ?`).run(`prefilter: ${j.reason}`, id);
        skip(kindOf(j.reason));
        continue;
      }
      const cool = check(db, { company: c.company, title: c.title, url });
      if (!cool.ok) { skip('applied here recently'); continue; } // a cooldown ends, so the listing stays
      out.open.push({ title: c.title, company: c.company, url, posted, note: before?.status === 'fit' ? 'already judged a fit' : j.verdict === 'STRETCH' ? `check: ${j.reason}` : undefined, pay: payMaxInr(c.salary) ? c.salary : undefined });
    }
  });
  out.open.sort((a, b) => String(b.posted ?? '').localeCompare(String(a.posted ?? '')));
  return out;
}
