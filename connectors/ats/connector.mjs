import { spawnSync } from 'node:child_process';
import { defineConnector, agent } from '../../src/connectors/define.mjs';
import { tx } from '../../src/db/index.mjs';
import { ENGINE_DIR, PROFILE_DIR } from '../../src/config/paths.mjs';
import { importPipeline, importScanHistory } from './ingest.mjs';

// Company career pages on public ATSs (Greenhouse, Lever, Ashby, Workable,
// Workday, SmartRecruiters, Recruitee, BambooHR, ...). Finding is career-ops's
// zero-token API scanner over profile/portals.yml; applying is a Claude in Chrome
// form fill (file_upload attaches the resume), with Playwright as the fallback.
export default defineConnector({
  id: 'ats',
  label: 'Company career pages (public ATS boards)',
  resumeMode: 'per-application',
  notes: 'Companies and title filters: profile/portals.yml. Career-site database: vendor/career-ops/employers/.',

  find(ctx) {
    if (!ctx.offline) {
      const args = ['scan.mjs', '--quiet', ...(ctx.args ?? [])];
      const r = spawnSync('node', args, { cwd: ENGINE_DIR, stdio: 'inherit' });
      if (r.status === 1) throw new Error('scan.mjs: configuration or fatal error');
    }
    const stats = { pipeline: 0, scanHistory: 0, newListings: 0 };
    // One transaction: ~37k upserts commit once instead of once each (74 s -> seconds).
    tx(ctx.db, () => {
      importPipeline(ctx.db, PROFILE_DIR, ctx.runId, stats);
      importScanHistory(ctx.db, PROFILE_DIR, ctx.runId, stats);
    });
    return stats;
  },

  apply: agent({ playbook: '.claude/skills/veyro-apply/boards/ats.md', actor: 'claude-in-chrome' }),
});
