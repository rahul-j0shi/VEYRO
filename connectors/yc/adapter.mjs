import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profilePath } from '../../src/domain/profile/index.mjs';
import { ingestYc } from './ingest.mjs';
import { fetchFresh } from './fresh.mjs';

const PY = join(dirname(fileURLToPath(import.meta.url)), 'py');

function runPy(script, args = []) {
  const r = spawnSync('python3', [join(PY, script), ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${script} exited ${r.status}`);
}

export default {
  // Company directory + founders. Cached pages are reused; only new ones are fetched.
  research(input) {
    if (!input.offline) runPy('yc_companies.py', input.args ?? []);
    return ingestYc(input.db, profilePath('data', 'yc'), input.runId);
  },

  // Newest first: the public /jobs pages give YC's recent postings in a dozen requests (fresh.mjs).
  // The full per-company harvest (yc_jobs.py, hours; its cache never expires) runs only with --full.
  async find(input) {
    const args = input.args ?? [];
    if (!input.offline && args.includes('--full')) runPy('yc_jobs.py', args.filter((a) => a !== '--full'));
    const cache = ingestYc(input.db, profilePath('data', 'yc'), input.runId);
    const fresh = input.offline ? null : await fetchFresh(input.db, profilePath('data', 'yc'), input.runId);
    return { ...cache, fresh };
  },
};
