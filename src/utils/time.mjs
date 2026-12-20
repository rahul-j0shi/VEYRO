// Time helpers. Every stored timestamp is an ISO-8601 string in UTC.
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;

export const now = () => new Date().toISOString();

/** ISO time `ms` milliseconds before `at`. */
export const isoAgo = (ms, at = Date.now()) => new Date(at - ms).toISOString();

/** Days between an ISO time and `at`. */
export const daysAgo = (iso, at = Date.now()) => (at - new Date(iso).getTime()) / DAY_MS;
