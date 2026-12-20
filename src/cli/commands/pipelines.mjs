// Code pipelines: find, research, screen, triage, import.
import { openDb } from '../../db/index.mjs';
import { loadMe } from '../../domain/profile/index.mjs';
import * as screening from '../../domain/screening/screen.mjs';
import { bandOf } from '../../domain/screening/band.mjs';
import { floorFor } from '../../domain/screening/prefs.mjs';
import { flags, print, withDb } from '../helpers.mjs';

export default (argv) => ({
  // veyro find [--connector ats|yc] [--offline] [--no-triage] [--triage-limit 50]
  //   code find steps -> free prefilter -> lean Haiku triage. --offline re-reads caches only.
  async find() {
    const f = flags(argv);
    const { find } = await import('../../pipelines/run.mjs');
    const db = openDb();
    try {
      print(await find(db, { connector: f.connector ?? f._[0], offline: Boolean(f.offline), triage: !f['no-triage'], triageLimit: Number(f['triage-limit'] ?? 50) }));
    } finally {
      db.close();
    }
  },


  // veyro research [--connector yc] [--offline]
  async research() {
    const f = flags(argv);
    const { research } = await import('../../pipelines/run.mjs');
    const db = openDb();
    try {
      print(await research(db, { connector: f.connector, offline: Boolean(f.offline) }));
    } finally {
      db.close();
    }
  },


  // free prefilter of listings still 'new', then the experience band over every active listing
  screen() {
    const me = loadMe();
    const band = bandOf(me);
    print(withDb((db) => ({
      band: `${band.min}-${band.max} yrs`,
      screened: screening.screenNew(db, { minimumInr: Number(me.compensation?.minimum_lpa ?? 0) * 100_000, band, floorFor: floorFor(db, me) }),
      ...screening.screenBand(db, band),
    })));
  },


  // veyro triage [--limit 50] [--workers 2] [--model haiku]
  async triage() {
    const f = flags(argv);
    const { triage } = await import('../../pipelines/triage.mjs');
    const db = openDb();
    try {
      print(await triage(db, { limit: Number(f.limit ?? 50), workers: Number(f.workers ?? 2), model: f.model ?? 'haiku', connector: f.connector ?? f._[0] ?? null }));
    } finally {
      db.close();
    }
  },


  async import(source, ...rest) {
    if (source !== 'career-ops') throw new Error('usage: veyro import career-ops [path]');
    const { importCareerOps } = await import('../../../scripts/import-career-ops.mjs');
    await importCareerOps(rest[0]);
  },
});
