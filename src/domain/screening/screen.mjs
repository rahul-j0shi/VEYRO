// Zero-token prefilter, ported from connectors/yc/py/prefilter_pipeline.py (rules from
// modes/_brief.md). Uses only what a scan already knows: title, location,
// salary text, stated minimum years. DROP -> skip; KEEP / STRETCH -> on to triage.
import { now } from '../../db/index.mjs';
import { inBand, payMaxInr, paysAboveCurrent, DEFAULT_BAND } from './band.mjs';
import { regionOf } from '../../utils/listing.mjs';

const DROP_TITLE = /\b(staff|principal|director|head|vp|vice president|chief|manager|lead|intern|internship|front[- ]?end|ios|android|mobile|designer|qa|sdet|test engineer|recruit(er|ing)?|sales|account executive|support|marketing|devrel|developer advocate|hardware|electrical|mechanical|firmware|embedded|robot(ics)?|fpga|asic|analyst|quant(itative)?|researcher|scientist|phd|sde[ -]?(iii|3|iv|4)|senior staff|devops|site reliability|sre|security engineer|solutions? architect|architect|customer success|legal|kotlin)\b/i;
const SENIOR = /\b(senior|sr\.?)\b/i;
const FRESHER = /\b(fresher|freshers|trainee|graduate trainee|campus hire|new grad(uate)? program)\b/i;
const INDIA = /india|bengaluru|bangalore|gurugram|gurgaon|noida|delhi|mumbai|pune|hyderabad|chennai|kolkata|ahmedabad/i;
const REMOTE = /remote|anywhere|worldwide/i;
// "Remote (United Kingdom)", "Remote - US", "US-Remote": remote, but only inside another country.
// A remote option open to India: "Remote (Asia)", "Remote - APAC", "Remote (Worldwide)".
const OPEN_REMOTE = /remote\s*[-(:,]?\s*(asia|apac|global|worldwide|anywhere)/i;
const PINNED_REMOTE = /remote\s*[-(:,]\s*(?!india|worldwide|global|anywhere|apac|asia)[a-z]|\b(us|usa|united states|uk|eu|emea|europe|canada)[ -]remote/i;

/** @returns {{verdict: 'KEEP'|'STRETCH'|'DROP', reason: string}} */
export function judge({ title = '', location = '', salary_text = '', min_years = null, max_years = null }, { minimumInr = 1_500_000, band = DEFAULT_BAND } = {}) {
  const t = DROP_TITLE.exec(title);
  if (t) return { verdict: 'DROP', reason: `title: ${t[0]}` };
  if (FRESHER.test(title) && !paysAboveCurrent(salary_text, band)) return { verdict: 'DROP', reason: 'title: fresher / entry programme' };
  const y = min_years ?? null;
  const b = inBand(y, max_years, band, salary_text);
  if (!b.ok) return { verdict: 'DROP', reason: b.reason };
  const pay = payMaxInr(salary_text);
  if (pay !== null && pay < minimumInr) return { verdict: 'DROP', reason: `salary ${salary_text} below floor` };

  const notes = [];
  let verdict = 'KEEP';
  if (SENIOR.test(title) && y === null) { verdict = 'STRETCH'; notes.push('senior, yrs unstated'); }
  if (INDIA.test(location)) notes.push('India');
  else if (REMOTE.test(location) && PINNED_REMOTE.test(location)) { verdict = 'STRETCH'; notes.push('remote limited to another country'); }
  else if (REMOTE.test(location)) notes.push('remote');
  else notes.push('abroad: needs sponsorship check');
  return { verdict, reason: notes.join(', ') };
}

// Screen every listing still at status 'new'. Returns counts.
export function screenNew(db, opts = {}) {
  const rows = db.prepare(`SELECT id, connector, title, location, salary_text, min_years, max_years FROM listings WHERE status = 'new'`).all();
  const t = now();
  const ins = db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'prefilter', ?, ?, ?)`);
  const drop = db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ?`);
  const keep = db.prepare(`UPDATE listings SET status = 'seen' WHERE id = ?`);
  const counts = { KEEP: 0, STRETCH: 0, DROP: 0 };
  for (const r of rows) {
    // a board can set its own pay floor (core/prefs.mjs); otherwise the global one applies
    const j = judge(r, opts.floorFor ? { ...opts, minimumInr: opts.floorFor(r.connector) } : opts);
    ins.run(r.id, j.verdict, j.reason, t);
    if (j.verdict === 'DROP') drop.run(`prefilter: ${j.reason}`, r.id);
    else keep.run(r.id);
    counts[j.verdict]++;
  }
  return counts;
}

// Apply the experience band to every active listing (and bring back ones a wider band now allows).
// Out of band -> skip with a "band:" reason; back in band -> fit if triage passed it, else seen.
export function screenBand(db, band = DEFAULT_BAND) {
  const counts = { out: 0, back: 0, pinned_remote: 0 };
  const t = now();
  // Remote only for other countries ("Remote (United States, Europe)") isn't open to the user (modes/_brief.md hard DQ).
  const remoteRows = db.prepare(`SELECT id, location FROM listings WHERE status IN ('new','seen','fit','maybe') AND location LIKE '%remote%'`).all();
  const pin = db.prepare(`UPDATE listings SET status = 'skip', region = 'abroad', skip_reason = ? WHERE id = ?`);
  for (const l of remoteRows) {
    if (regionOf(l.location) !== 'india' && PINNED_REMOTE.test(l.location) && !OPEN_REMOTE.test(l.location)) {
      pin.run(`remote only outside India: ${l.location}`, l.id);
      counts.pinned_remote++;
    }
  }
  const active = db.prepare(`SELECT id, min_years, max_years, salary_text FROM listings WHERE status IN ('new','seen','fit','maybe')
    AND (min_years IS NOT NULL OR max_years IS NOT NULL)`).all();
  const out = db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ?`);
  const note = db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'prefilter', 'DROP', ?, ?)`);
  for (const l of active) {
    const b = inBand(l.min_years, l.max_years, band, l.salary_text);
    if (!b.ok) {
      out.run(`band: ${b.reason}`, l.id);
      note.run(l.id, `band: ${b.reason}`, t);
      counts.out++;
    }
  }
  // Parked by the band, or by the prefilter for being junior: back when the band (or the pay rule) now allows it.
  const parked = db.prepare(`SELECT id, min_years, max_years, salary_text, skip_reason FROM listings WHERE status = 'skip'
    AND (skip_reason LIKE 'band:%' OR skip_reason LIKE 'prefilter: asks %below your%' OR skip_reason LIKE 'prefilter: title: fresher%')`).all();
  const back = db.prepare(`UPDATE listings SET status = CASE WHEN EXISTS (SELECT 1 FROM screenings s WHERE s.listing_id = listings.id
      AND s.stage = 'triage' AND s.verdict = 'PASS') THEN 'fit' ELSE 'seen' END, skip_reason = NULL WHERE id = ?`);
  for (const l of parked) {
    const fresher = l.skip_reason.startsWith('prefilter: title: fresher');
    if (fresher ? paysAboveCurrent(l.salary_text, band) : inBand(l.min_years, l.max_years, band, l.salary_text).ok) {
      back.run(l.id);
      counts.back++;
    }
  }
  return counts;
}
