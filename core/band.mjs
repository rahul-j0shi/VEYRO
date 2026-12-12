// Rahul's experience band (profile/me.yml -> targets.experience_band, default 2-3 years).
// A posting fits when the range it asks for overlaps the band:
//   asks 1+, 2+, 3+, 2-5, "any"  -> in band
//   asks 4+, 5+                  -> above band
//   asks 0-1, fresher            -> below band
// Unknown years are left to the JD read (triage, apply).

export const DEFAULT_BAND = Object.freeze({ min: 2, max: 3 });

export function bandOf(me) {
  const b = me?.targets?.experience_band;
  const min = Number(b?.min);
  const max = Number(b?.max);
  return Number.isFinite(min) && Number.isFinite(max) && min <= max ? { min, max } : DEFAULT_BAND;
}

/** @returns {{ok: boolean, reason: string|null}} */
export function inBand(minYears, maxYears, band = DEFAULT_BAND) {
  const lo = minYears ?? null;
  const hi = maxYears ?? null;
  if (lo !== null && lo > band.max) return { ok: false, reason: `asks ${lo}+ yrs, above your ${band.min}-${band.max} yr band` };
  if (hi !== null && hi < band.min) return { ok: false, reason: `asks ${lo ?? 0}-${hi} yrs, below your ${band.min}-${band.max} yr band` };
  return { ok: true, reason: null };
}
