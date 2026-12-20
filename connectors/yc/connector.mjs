import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConnector, agent } from '../../src/connectors/define.mjs';
import { profilePath } from '../../src/domain/profile/index.mjs';
import { ingestYc } from './ingest.mjs';
import { fetchFresh } from './fresh.mjs';

const PY = join(dirname(fileURLToPath(import.meta.url)), 'py');

function runPy(script, args = []) {
  const r = spawnSync('python3', [join(PY, script), ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${script} exited ${r.status}`);
}

export default defineConnector({
  id: 'yc',
  label: 'Y Combinator (companies, founders, Work at a Startup jobs)',
  requiresLogin: true,
  loginUrl: 'https://www.workatastartup.com',
  loginCheckUrl: 'https://www.workatastartup.com/companies', // opens only when signed in
  resumeMode: 'profile',
  notes: 'Research and find are code (public YC pages, cached under profile/data/yc). Apply needs a signed-in YC account.',

  // Company directory + founders. Cached pages are reused; only new ones are fetched.
  research(ctx) {
    if (!ctx.offline) runPy('yc_companies.py', ctx.args ?? []);
    return ingestYc(ctx.db, profilePath('data', 'yc'), ctx.runId);
  },

  // Newest first: the public /jobs pages give YC's recent postings in a dozen requests (fresh.mjs).
  // The full per-company harvest (yc_jobs.py, hours; its cache never expires) runs only with --full.
  async find(ctx) {
    const args = ctx.args ?? [];
    if (!ctx.offline && args.includes('--full')) runPy('yc_jobs.py', args.filter((a) => a !== '--full'));
    const cache = ingestYc(ctx.db, profilePath('data', 'yc'), ctx.runId);
    const fresh = ctx.offline ? null : await fetchFresh(ctx.db, profilePath('data', 'yc'), ctx.runId);
    return { ...cache, fresh };
  },

  apply: agent({ playbook: '.claude/skills/veyro-apply/boards/yc.md', actor: 'claude-in-chrome' }),
});
