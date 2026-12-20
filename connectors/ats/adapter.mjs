import { tx } from '../../src/db/index.mjs';
import { join } from 'node:path';
import { PROFILE_DIR, DATA_DIR } from '../../src/config/paths.mjs';
import { discoverAtsBoards, mergedPortals } from '../../src/domain/fetch/ats-discovery.mjs';
import { runEngine } from '../../src/libs/platform-engine/index.mjs';
import { importPipeline, importScanHistory } from './ingest.mjs';

export default {
  // input: { db, runId, offline, args, route }
  find(input) {
    let discovered = null;
    if (!input.offline) {
      // your portals.yml plus the company boards found from listings on every other source
      discoverAtsBoards(input.db);
      discovered = mergedPortals(input.db, { mine: join(PROFILE_DIR, 'portals.yml'), out: join(DATA_DIR, 'portals.merged.yml') });
      const r = runEngine(['scan.mjs', '--quiet', ...(input.args ?? [])], { stdio: 'inherit', env: { ...process.env, CAREER_OPS_PORTALS: discovered.path } });
      if (r.status === 1) throw new Error('scan.mjs: configuration or fatal error');
    }
    const stats = { pipeline: 0, scanHistory: 0, newListings: 0 };
    // One transaction: ~37k upserts commit once instead of once each (74 s -> seconds).
    tx(input.db, () => {
      importPipeline(input.db, PROFILE_DIR, input.runId, stats, input.route);
      importScanHistory(input.db, PROFILE_DIR, input.runId, stats, input.route);
    });
    return discovered ? { ...stats, boards: { yours: discovered.mine, found: discovered.added } } : stats;
  },
};
