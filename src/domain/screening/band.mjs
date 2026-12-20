// Rahul's experience band (profile/me.yml -> targets.experience_band, default 2-3 years).
// A posting fits when the range it asks for overlaps the band:
//   asks 1+, 2+, 3+, 2-5, "any"  -> in band
//   asks 4+, 5+                  -> above band
//   asks 0-1, fresher            -> below band, unless the pay beats Rahul's current CTC
//                                   (experience_band.below_ok_if_pays_above_current in me.yml)
// experience_band.strict_min: true -> the posting's own minimum must be at least band.min
//   (1+, 1-3 are out too), and above band.max stays out as before.
// Unknown years are left to the JD read (triage, apply).

export const DEFAULT_BAND = Object.freeze({ min: 2, max: 3 });

export function bandOf(me) {
  const b = me?.targets?.experience_band;
  const min = Number(b?.min);
  const max = Number(b?.max);
  const band = Number.isFinite(min) && Number.isFinite(max) && min <= max ? { min, max } : { ...DEFAULT_BAND };
  const ctc = Number(me?.compensation?.current_ctc_lpa);
  if (b?.below_ok_if_pays_above_current === true && ctc > 0) band.belowOkAboveInr = ctc * 100_000;
  if (b?.strict_min === true) band.strictMin = true;
  return band;
}

// Highest INR figure in a salary text, in rupees: "₹15L – ₹22L", "₹1M - ₹2.5M INR", "15-20 LPA",
// "800000-1200000 INR", "₹800K". Not INR (or no number) -> null.
const UNIT = { l: 1e5, lpa: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, m: 1e6, k: 1e3, cr: 1e7, crore: 1e7 };
export function payMaxInr(s) {
  if (!s || !/INR|₹|LPA|lakh|\blacs?\b/i.test(s)) return null;
  const text = s.replace(/,/g, '');
  const whole = /LPA|lakh|\blacs?\b/i.test(text) ? 1e5 : 1;
  let max = null;
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|crore|cr|l|m|k)?\b/gi)) {
    const v = Number(m[1]) * (m[2] ? UNIT[m[2].toLowerCase()] : whole);
    if (max === null || v > max) max = v;
  }
  return max;
}

/** @returns {{ok: boolean, reason: string|null}} */
// salaryText only matters below the band: a junior role that pays more than the current CTC still counts.
export function inBand(minYears, maxYears, band = DEFAULT_BAND, salaryText = null) {
  const lo = minYears ?? null;
  const hi = maxYears ?? null;
  if (lo !== null && lo > band.max) return { ok: false, reason: `asks ${lo}+ yrs, above your ${band.min}-${band.max} yr band` };
  if (band.strictMin && lo !== null && lo < band.min) {
    return { ok: false, reason: `asks ${lo}${hi !== null ? `-${hi}` : '+'} yrs, minimum must be ${band.min}+` };
  }
  if (hi !== null && hi < band.min && !paysAboveCurrent(salaryText, band)) {
    return { ok: false, reason: `asks ${lo ?? 0}-${hi} yrs, below your ${band.min}-${band.max} yr band` };
  }
  return { ok: true, reason: null };
}

export function paysAboveCurrent(salaryText, band = DEFAULT_BAND) {
  const pay = payMaxInr(salaryText);
  return Boolean(band.belowOkAboveInr) && pay !== null && pay > band.belowOkAboveInr;
}
