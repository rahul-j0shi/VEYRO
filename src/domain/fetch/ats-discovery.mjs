// Finding more companies' own career feeds. Most jobs on Naukri, LinkedIn or a public feed are
// also on the company's own ATS board, which VEYRO reads as code, for free, within its terms.
// Every listing whose link points at a known ATS board marks its company's board; the ats
// connector then scans those boards too, next to the ones in profile/portals.yml.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { load as loadYaml, dump as dumpYaml } from 'js-yaml';
import { now } from '../../db/index.mjs';

// provider id (as the engine names it) -> the board URL pattern, slug in group 1
export const ATS_BOARDS = Object.freeze([
  ['greenhouse', /^https:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/([a-z0-9_-]+)/i, (s) => `https://job-boards.greenhouse.io/${s}`],
  ['lever', /^https:\/\/jobs(?:\.eu)?\.lever\.co\/([a-z0-9_.-]+)/i, (s) => `https://jobs.lever.co/${s}`],
  ['ashby', /^https:\/\/jobs\.ashbyhq\.com\/([a-z0-9_.%-]+)/i, (s) => `https://jobs.ashbyhq.com/${s}`],
  ['workable', /^https:\/\/apply\.workable\.com\/([a-z0-9_-]+)/i, (s) => `https://apply.workable.com/${s}/`],
  ['smartrecruiters', /^https:\/\/(?:jobs|careers)\.smartrecruiters\.com\/([a-z0-9_-]+)/i, (s) => `https://jobs.smartrecruiters.com/${s}`],
  ['recruitee', /^https:\/\/([a-z0-9-]+)\.recruitee\.com/i, (s) => `https://${s}.recruitee.com/`],
]);
const NOT_A_SLUG = new Set(['embed', 'jobs', 'job', 'api', 'v1', 'careers', 'www']);

/** { provider, board } for a URL on a known ATS board, else null. */
export function atsBoardOf(url) {
  for (const [provider, re, board] of ATS_BOARDS) {
    const m = re.exec(String(url ?? ''));
    if (m && !NOT_A_SLUG.has(m[1].toLowerCase())) return { provider, board: board(m[1].toLowerCase()) };
  }
  return null;
}

/** Mark companies' ATS boards from their listings' links. Only companies with a job you'd want count. */
export function discoverAtsBoards(db) {
  const rows = db.prepare(`SELECT DISTINCT l.company_id, l.url, l.apply_url FROM listings l JOIN companies c ON c.id = l.company_id
    WHERE c.ats_board_url IS NULL AND l.status NOT IN ('skip','closed')`).all();
  const set = db.prepare('UPDATE companies SET ats_provider = ?, ats_board_url = ?, updated_at = ? WHERE id = ? AND ats_board_url IS NULL');
  let found = 0;
  for (const r of rows) {
    const hit = atsBoardOf(r.apply_url) ?? atsBoardOf(r.url);
    if (hit && set.run(hit.provider, hit.board, now(), r.company_id).changes) found++;
  }
  return { found };
}

/**
 * The portals file the scan reads: yours (profile/portals.yml) plus every discovered board that
 * isn't in it yet, newest companies first, up to `limit`. Written to `out`; yours is never changed.
 */
export function mergedPortals(db, { mine, out, limit = 300 }) {
  const base = existsSync(mine) ? loadYaml(readFileSync(mine, 'utf8')) ?? {} : {};
  const tracked = Array.isArray(base.tracked_companies) ? [...base.tracked_companies] : [];
  const known = new Set(tracked.flatMap((t) => [String(t.careers_url ?? '').toLowerCase().replace(/\/$/, ''), String(t.name ?? '').toLowerCase()]));
  const found = db.prepare(`SELECT name, ats_board_url FROM companies WHERE ats_board_url IS NOT NULL ORDER BY updated_at DESC LIMIT ?`).all(limit);
  let added = 0;
  for (const c of found) {
    const url = c.ats_board_url.toLowerCase().replace(/\/$/, '');
    if (known.has(url) || known.has(c.name.toLowerCase())) continue;
    tracked.push({ name: c.name, careers_url: c.ats_board_url, enabled: true, notes: 'found by VEYRO from a listing' });
    known.add(url);
    added++;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `# Written by VEYRO for each scan: profile/portals.yml plus ATS boards found from listings.\n# Edit profile/portals.yml, not this file.\n${dumpYaml({ ...base, tracked_companies: tracked }, { lineWidth: 200 })}`);
  return { path: out, mine: tracked.length - added, added };
}
