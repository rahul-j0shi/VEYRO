// Kept for older callers: the picker is matchResume now (multi-signal, with reasons).
import { matchResume } from './match.mjs';

/** @deprecated use matchResume(job, variants) */
export const pickVariant = (jd, variants) => matchResume(jd, variants);
