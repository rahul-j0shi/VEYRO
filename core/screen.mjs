// Zero-token prefilter, ported from Rahul's prefilter_pipeline.py (rules from
// modes/_brief.md). Uses only what a scan already knows: title, location,
// salary text, stated minimum years. DROP -> skip; KEEP / STRETCH -> on to triage.
import { now } from './db.mjs';

const DROP_TITLE = /\b(staff|principal|director|head|vp|vice president|chief|manager|lead|intern|internship|front[- ]?end|ios|android|mobile|designer|qa|sdet|test engineer|recruit(er|ing)?|sales|account executive|support|marketing|devrel|developer advocate|hardware|electrical|mechanical|firmware|embedded|robot(ics)?|fpga|asic|analyst|quant(itative)?|researcher|scientist|phd|sde[ -]?(iii|3|iv|4)|senior staff|devops|site reliability|sre|security engineer|solutions? architect|architect|customer success|legal|kotlin)\b/i;
const SENIOR = /\b(senior|sr\.?)\b/i;
const INDIA = /india|bengaluru|bangalore|gurugram|gurgaon|noida|delhi|mumbai|pune|hyderabad|chennai|kolkata|ahmedabad/i;
const REMOTE = /remote|anywhere|worldwide/i;
// "Remote (United Kingdom)", "Remote - US", "US-Remote": remote, but only inside another country.
const PINNED_REMOTE = /remote\s*[-(:,]\s*(?!india|worldwide|global|anywhere|apac|asia)[a-z]|\b(us|usa|united states|uk|eu|emea|europe|canada)[ -]remote/i;

function inrMax(s) {
  if (!s || !/INR|₹|LPA/i.test(s)) return null;
  const nums = (s.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return null;
  const max = Math.max(...nums);
  return /LPA|lakh/i.test(s) ? max * 100_000 : max;
}

/** @returns {{verdict: 'KEEP'|'STRETCH'|'DROP', reason: string}} */
export function judge({ title = '', location = '', salary_text = '', min_years = null }, { minimumInr = 1_500_000 } = {}) {
  const t = DROP_TITLE.exec(title);
  if (t) return { verdict: 'DROP', reason: `title: ${t[0]}` };
  const y = min_years ?? null;
  if (y !== null && y >= 5) return { verdict: 'DROP', reason: `needs ${y}+ yrs` };
  const pay = inrMax(salary_text);
  if (pay !== null && pay < minimumInr) return { verdict: 'DROP', reason: `salary ${salary_text} below floor` };

  const notes = [];
  let verdict = 'KEEP';
  if (y === 4) { verdict = 'STRETCH'; notes.push('needs 4 yrs'); }
  if (SENIOR.test(title) && y === null) { verdict = 'STRETCH'; notes.push('senior, yrs unstated'); }
  if (INDIA.test(location)) notes.push('India');
  else if (REMOTE.test(location) && PINNED_REMOTE.test(location)) { verdict = 'STRETCH'; notes.push('remote limited to another country'); }
  else if (REMOTE.test(location)) notes.push('remote');
  else notes.push('abroad: needs sponsorship check');
  return { verdict, reason: notes.join(', ') };
}

// Screen every listing still at status 'new'. Returns counts.
export function screenNew(db, opts = {}) {
  const rows = db.prepare(`SELECT id, title, location, salary_text, min_years FROM listings WHERE status = 'new'`).all();
  const t = now();
  const ins = db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'prefilter', ?, ?, ?)`);
  const drop = db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ?`);
  const keep = db.prepare(`UPDATE listings SET status = 'seen' WHERE id = ?`);
  const counts = { KEEP: 0, STRETCH: 0, DROP: 0 };
  for (const r of rows) {
    const j = judge(r, opts);
    ins.run(r.id, j.verdict, j.reason, t);
    if (j.verdict === 'DROP') drop.run(`prefilter: ${j.reason}`, r.id);
    else keep.run(r.id);
    counts[j.verdict]++;
  }
  return counts;
}
