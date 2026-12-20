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

// "3+ years" -> 3, "1-3 yrs" -> 1, "Any (new grads ok)" -> 0, unknown -> null
export function parseMinYears(text) {
  if (text === null || text === undefined) return null;
  const s = String(text).toLowerCase();
  if (/new grad|any|fresher|entry/.test(s)) return 0;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export function connectorForUrl(url) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'manual';
  }
  const table = [
    [/ycombinator\.com|workatastartup\.com/, 'yc'],
    [/linkedin\.com/, 'linkedin'],
    [/naukri\.com/, 'naukri'],
    [/indeed\./, 'indeed'],
    [/hirist\./, 'hirist'],
    [/hackajob\./, 'hackajob'],
    [/instahyre\.com/, 'instahyre'],
    [/cutshort\.io/, 'cutshort'],
    [/wellfound\.com|angel\.co/, 'wellfound'],
    [/shine\.com/, 'shine'],
    [/foundit\.in|monsterindia\./, 'foundit'],
    [/glassdoor\./, 'glassdoor'],
    [/uplers\.com/, 'uplers'],
    [/arc\.dev/, 'arc'],
  ];
  for (const [re, id] of table) if (re.test(host)) return id;
  return 'ats';
}

// "5 months", "about 1 year", "3 days ago", "an hour" -> the date that long before `ref` (YYYY-MM-DD).
// YC job pages state age, not dates, as of when the page was saved.
const UNIT_DAYS = { minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30.44, year: 365.25 };
export function ageToDate(text, ref = new Date()) {
  if (!text) return null;
  const m = String(text).toLowerCase().match(/(\d+|an?|one)\s*(minute|hour|day|week|month|year)s?/);
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  const d = new Date(ref.getTime() - n * UNIT_DAYS[m[2]] * 86_400_000);
  return d.toISOString().slice(0, 10);
}
