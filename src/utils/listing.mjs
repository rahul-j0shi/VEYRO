const INDIA = /\b(india|bengaluru|bangalore|hyderabad|noida|gurugram|gurgaon|delhi|ncr|mumbai|pune|chennai|kolkata|ahmedabad|jaipur|kochi|chandigarh|indore)\b/i;
const INDIA_CODE = /(^|[\s,(/])IN([\s,)/]|$)/; // country code, case-sensitive: "Bengaluru, KA, IN", "Remote (IN)"
const REMOTE = /\bremote\b|\banywhere\b|\bworldwide\b/i;
const ELSEWHERE = /\b(US|USA|United States|UK|United Kingdom|Canada|Europe|EU|EMEA|Germany|France|Netherlands|Spain|Poland|Ireland|Australia|Singapore|Japan|Brazil|Mexico|LATAM|Americas|APAC|Dubai|UAE)\b/;

// india: any India location (incl. "Remote (IN)"); remote: remote with no country
// pinned; abroad: everything else.
export function regionOf(location) {
  if (!location) return null;
  if (INDIA.test(location) || INDIA_CODE.test(location)) return 'india';
  if (REMOTE.test(location)) return ELSEWHERE.test(location) ? 'abroad' : 'remote';
  return 'abroad';
}

// "2-5 years" -> {min 2, max 5}; "3+ years" -> {3, null}; "Any (new grads ok)" -> {0, null};
// "0-1 yrs" -> {0, 1}; "pref 3+", "3/5+" -> {3, null}; "unread", "none stated", null -> {null, null}
export function parseYearsRange(text) {
  if (text === null || text === undefined) return { min: null, max: null };
  const s = String(text).toLowerCase();
  if (/unread|none stated|not stated/.test(s)) return { min: null, max: null };
  if (/new grad|^\s*any|fresher/.test(s) && !/\d/.test(s.replace(/new grads?/, ''))) return { min: 0, max: /fresher/.test(s) ? 1 : null };
  const range = s.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const one = s.match(/(\d+(?:\.\d+)?)/);
  return one ? { min: Number(one[1]), max: null } : { min: null, max: null };
}

// Years stated in free text (a feed teaser, a title): only numbers followed by "years" count, so
// "a team of 40" or "Engineer 2" is not experience. A full JD goes through screening/jd.mjs instead.
export function yearsInText(text) {
  const m = String(text ?? '').match(/(\d{1,2}(?:\.\d)?)\s*(?:(?:-|–|to)\s*(\d{1,2}(?:\.\d)?))?\s*\+?\s*(?:years?|yrs?)\b/i);
  return m ? { min: Number(m[1]), max: m[2] ? Number(m[2]) : null } : { min: null, max: null };
}

// "3+ years" -> 3, "1-3 yrs" -> 1, "Any (new grads ok)" -> 0, unknown -> null
export function parseMinYears(text) {
  if (text === null || text === undefined) return null;
  const s = String(text).toLowerCase();
  if (/new grad|any|fresher|entry/.test(s)) return 0;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

// "5 months", "about 1 year", "3 days ago", "30+ days ago", "3d", "yesterday", "just now" -> the
// date that long before `ref` (YYYY-MM-DD). YC job pages state age, not dates, as of when the page was saved.
const UNIT_DAYS = { minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30.44, year: 365.25 };
const SHORT_UNIT = { h: 'hour', d: 'day', w: 'week', mo: 'month', y: 'year' };
export function ageToDate(text, ref = new Date()) {
  if (!text) return null;
  const s = String(text).toLowerCase();
  const back = (days) => new Date(ref.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const m = s.match(/(\d+|an?|one|few)\s*\+?\s*(minute|hour|day|week|month|year)s?/) ?? s.match(/(\d+)\s*\+?\s*(h|d|w|mo|y)(?![a-z])/);
  if (m) return back((/^\d+$/.test(m[1]) ? Number(m[1]) : m[1] === 'few' ? 3 : 1) * UNIT_DAYS[SHORT_UNIT[m[2]] ?? m[2]]);
  if (/yesterday/.test(s)) return back(1);
  if (/^\s*new\s*$|\btoday\b|just (now|posted)|moments? ago/.test(s)) return back(0);
  return null;
}

const AGE_PART = /^(?:\d+\+?\s+(?:minute|hour|day|week|month|year)s?\s+ago|today|yesterday|just (?:now|posted))$/i;
const PAY_PART = /^[$€£₹]\s?\d[\d,.]*\s?[KkLMm]?\b/;

/**
 * Some sources put a whole card line in the location: "$175K–$225K·Remote - US·5 months ago". Take the
 * age and the pay out of it, so an old job isn't treated as posted the day it was first seen.
 * @returns {{ location: string|null, posted: string|null, salary: string|null }}
 */
export function splitLocation(text, seen = new Date()) {
  const parts = String(text ?? '').split('·').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { location: text ?? null, posted: null, salary: null };
  const age = parts.find((p) => AGE_PART.test(p));
  const pay = parts.find((p) => PAY_PART.test(p));
  return {
    location: parts.filter((p) => p !== age && p !== pay).join(' · ') || null,
    posted: age ? ageToDate(age, seen) : null,
    salary: pay ?? null,
  };
}
