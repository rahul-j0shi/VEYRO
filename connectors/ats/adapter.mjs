import { tx } from '../../src/db/index.mjs';
import { PROFILE_DIR } from '../../src/config/paths.mjs';
import { runEngine } from '../../src/libs/platform-engine/index.mjs';
import { importPipeline, importScanHistory } from './ingest.mjs';

export default {
  // input: { db, runId, offline, args, route }
  find(input) {
    if (!input.offline) {
      const r = runEngine(['scan.mjs', '--quiet', ...(input.args ?? [])], { stdio: 'inherit' });
      if (r.status === 1) throw new Error('scan.mjs: configuration or fatal error');
    }
    const stats = { pipeline: 0, scanHistory: 0, newListings: 0 };
    // One transaction: ~37k upserts commit once instead of once each (74 s -> seconds).
    tx(input.db, () => {
      importPipeline(input.db, PROFILE_DIR, input.runId, stats, input.route);
      importScanHistory(input.db, PROFILE_DIR, input.runId, stats, input.route);
    });
    return stats;
  },
};
