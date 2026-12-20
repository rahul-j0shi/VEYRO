import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { PROFILE_DIR } from '../../config/paths.mjs';

export function profilePath(...p) {
  return join(PROFILE_DIR, ...p);
}

export function loadMe() {
  const file = profilePath('me.yml');
  if (!existsSync(file)) {
    throw new Error(`no profile at ${file}. Copy profile.example/ to profile/ and fill it in.`);
  }
  return loadYaml(readFileSync(file, 'utf8'));
}

// Full-time experience on a given date, in every format forms ask for.
export function experience(me, on = new Date()) {
  const start = new Date(me?.experience?.full_time_start);
  if (Number.isNaN(start.getTime())) return { months: null, integer: null, decimal: null, text: 'unknown (set experience.full_time_start)' };
  let months = (on.getFullYear() - start.getFullYear()) * 12 + (on.getMonth() - start.getMonth());
  if (on.getDate() < start.getDate()) months -= 1;
  months = Math.max(0, months);
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return {
    months,
    integer: years,
    decimal: Math.floor((months / 12) * 10) / 10,
    text: `${years} year${years === 1 ? '' : 's'}${rem ? ` ${rem} month${rem === 1 ? '' : 's'}` : ''}`,
  };
}

// `ASK` values in me.yml, as dotted paths: what the flows must ask before relying on them.
export function unknowns(obj = loadMe(), prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v === 'ASK') out.push(key);
    else if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...unknowns(v, key));
  }
  return out;
}
