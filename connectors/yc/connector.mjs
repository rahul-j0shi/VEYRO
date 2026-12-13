import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConnector, agent } from '../../core/connector.mjs';
import { profilePath } from '../../core/profile.mjs';
import { ingestYc } from './ingest.mjs';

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

  // Job postings per company, then JD pages for the ones that pass the prefilter.
  find(ctx) {
    if (!ctx.offline) runPy('yc_jobs.py', ctx.args ?? []);
    return ingestYc(ctx.db, profilePath('data', 'yc'), ctx.runId);
  },

  apply: agent({ playbook: '.claude/skills/veyro-apply/boards/yc.md', actor: 'claude-in-chrome' }),
});
