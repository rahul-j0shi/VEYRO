// What a job description says about who can apply, read by code, so no model call is spent on a
// job the profile already rules out: the years it asks for, and a plain legal refusal.
//   years    -> min_years / max_years, only when the posting stated none itself and the JD's
//               wording is clear (src/engine/jd-years.mjs); the experience band then decides
//   refusal  -> skip with a "closed:" reason, only for a role in a country you can't work in
// Anything unclear is left alone for triage and the apply step to read.
import { now } from '../../db/index.mjs';
import { regionOf } from '../../utils/listing.mjs';
import { parseYearsRequirement } from '../../engine/jd-years.mjs';
import { inBand, DEFAULT_BAND } from './band.mjs';

const MIN_JD = 200; // shorter text is a teaser, not a JD

/** The years a JD clearly asks for, or nulls. */
export function yearsFromJd(jd) {
  const none = { min: null, max: null };
  if (String(jd ?? '').length < MIN_JD) return none;
  const r = parseYearsRequirement(jd);
  return r.status === 'stated' && r.confident ? { min: r.min, max: r.max } : none;
}

const REFUSALS = [
  [/\bmust be (?:a |an )?(?:u\.?s\.?|united states) (?:citizens?|persons?)\b/i, 'citizens or permanent residents only'],
  [/\b(?:u\.?s\.?|united states) citizenship (?:is )?(?:required|mandatory)\b/i, 'citizens only'],
  [/\b(?:requires?|must (?:have|hold|possess|maintain)|active) (?:an? )?(?:active |current |existing )?(?:u\.?s\.? )?(?:government )?(?:(?:top )?secret(?:\/sci)?|ts\/sci|security) clearance\b(?!,? or (?:are |be )?(?:eligible|able))/i, 'needs a security clearance'],
  [/\b(?:cannot|can't|unable to|not able to|do not|don't|does not|doesn't|will not|won't) (?:currently )?(?:offer|provide|support) (?:employment |work |any )?(?:visas?|visa sponsorship|sponsorship|work permits?)\b/i, "won't sponsor a visa"],
  [/\b(?:visa )?sponsorship (?:is )?(?:not|un)[ -]?available\b/i, "won't sponsor a visa"],
  [/\bno visa sponsorship\b/i, "won't sponsor a visa"],
  [/\bauthori[sz]ed to work\b[^.?!\n]{0,120}\bwithout (?:the need for |requiring )?(?:current or future )?(?:visa |employer |company )?sponsorship\b/i, "won't sponsor a visa"],
];
// An application question ("Do you hold an active clearance?") or an unfilled template isn't a refusal.
const NOT_A_STATEMENT = /\?|\bif applicable\b|\bdo you\b|\bare you\b|\bwill you\b/i;

const sentenceAt = (text, i, len) => {
  const start = Math.max(text.lastIndexOf('\n', i), text.lastIndexOf('. ', i), text.lastIndexOf('? ', i), text.lastIndexOf('* ', i)) + 1;
  const rest = text.slice(i + len);
  const end = rest.search(/[.?!\n]/);
  return text.slice(start, i + len + (end < 0 ? Math.min(rest.length, 200) : end + 1));
};

/** Why a role abroad is closed to someone who can't already work there, or null. Remote with no country pinned is open. */
export function refusalIn(jd, { location = '', authorizedIn = [] } = {}) {
  const text = String(jd ?? '').replace(/[‘’]/g, "'");
  if (text.length < MIN_JD || regionOf(location) !== 'abroad') return null;
  if (authorizedIn.some((c) => c && String(location).toLowerCase().includes(String(c).toLowerCase()))) return null;
  for (const [re, why] of REFUSALS) {
    const m = re.exec(text);
    if (m && !NOT_A_STATEMENT.test(sentenceAt(text, m.index, m[0].length))) return why;
  }
  return null;
}

/** What a JD screen needs from the profile. */
export const jdRules = (me = {}, band = DEFAULT_BAND) => ({ band, authorizedIn: [].concat(me.work_authorization?.authorized_in ?? []) });

/**
 * Screen one listing whose JD is on file. Fills its years; returns the skip reason, or null to keep it.
 * l: { id, jd_text, location, salary_text, min_years, max_years }
 */
export function screenJd(db, l, { band = DEFAULT_BAND, authorizedIn = [] } = {}) {
  let { min_years: min, max_years: max } = l;
  if (min == null && max == null) {
    ({ min, max } = yearsFromJd(l.jd_text));
    if (min != null || max != null) db.prepare('UPDATE listings SET min_years = ?, max_years = ? WHERE id = ?').run(min, max, l.id);
  }
  const b = inBand(min, max, band, l.salary_text);
  const closed = b.ok ? refusalIn(l.jd_text, { location: l.location, authorizedIn }) : null;
  const reason = b.ok ? (closed ? `closed: ${closed}` : null) : `band: ${b.reason}`;
  if (!reason) return null;
  db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ? AND status IN ('new','seen','fit','maybe')`).run(reason, l.id);
  db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'prefilter', 'DROP', ?, ?)`).run(l.id, reason, now());
  return reason;
}

/** Screen every active listing with a JD on file. Free. */
export function screenJds(db, rules = {}) {
  const rows = db.prepare(`SELECT id, jd_text, location, salary_text, min_years, max_years FROM listings
    WHERE status IN ('new','seen','fit','maybe') AND length(COALESCE(jd_text, '')) >= ${MIN_JD}`).all();
  const counts = { read: rows.length, band: 0, closed: 0 };
  for (const l of rows) {
    const reason = screenJd(db, l, rules);
    if (reason) counts[reason.split(':')[0]]++;
  }
  return counts;
}
