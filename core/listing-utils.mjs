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
    [/nextraise\./, 'nextraise'],
  ];
  for (const [re, id] of table) if (re.test(host)) return id;
  return 'ats';
}
