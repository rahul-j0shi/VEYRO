// Code pipelines: find, research, screen, triage, import.
import { openDb } from '../../db/index.mjs';
import { loadMe } from '../../domain/profile/index.mjs';
import { flags, print } from '../helpers.mjs';
import { targetingFrom, searchTerms, experienceQuery, classifyTitle } from '../../domain/targeting/index.mjs';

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


  // What VEYRO searches for and keeps, from your profile. veyro targeting [--title "Some Title"]
  targeting() {
    const f = flags(argv);
    const me = loadMe();
    const t = targetingFrom(me);
    const out = { roles: t.roles, families: [...t.families], search: searchTerms(t), experience: experienceQuery(me, t), keep: t.keep, drop: t.drop };
    if (f.title) out.title = { title: f.title, ...classifyTitle(f.title, t) };
    print(out);
  },

  // every free check on what's on file: titles, stated years, the JDs already read, the experience band; then the scores
  async screen() {
    const { screenAll } = await import('../../pipelines/run.mjs');
    const { scoreListings } = await import('../../domain/scoring/index.mjs');
    const me = loadMe();
    const targeting = targetingFrom(me);
    const db = openDb();
    try {
      print({ ...(await screenAll(db, me, targeting)), scored: scoreListings(db, { me, targeting }).scored });
    } finally {
      db.close();
    }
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
});
