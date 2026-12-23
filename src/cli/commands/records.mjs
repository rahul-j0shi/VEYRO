// Records and the tracker: check, record, apps, doc, set-status, queue, pending.
import { readFileSync, writeFileSync } from 'node:fs';
import { putDocument } from '../../db/index.mjs';
import { loadMe } from '../../domain/profile/index.mjs';
import { check, recordApplication, recordOutreach, recordQuestion, recordListings, queue, setStatus } from '../../domain/applications/tracker.mjs';
import { bandOf } from '../../domain/screening/band.mjs';
import { floorFor } from '../../domain/screening/prefs.mjs';
import { pending } from '../../domain/applications/gates.mjs';
import { flags, payload, print, withDb, logRun, currentRun } from '../helpers.mjs';
import { targetingFrom } from '../../domain/targeting/index.mjs';
import { getConnector } from '../../connectors/registry.mjs';
import { cardScript, cardUrl, cardDate } from '../../connectors/cards.mjs';
import { parseCards, screenCards } from '../../domain/screening/cards.mjs';

export default (argv) => ({
  // veyro check --company X --title Y [--url U] [--email E] [--person P]  -> exit 0 ok, 3 blocked
  check() {
    const f = flags(argv);
    const r = withDb((db) => check(db, f));
    print(r);
    if (!r.ok) process.exitCode = 3;
  },


  // veyro record application|outreach|question '<json>' | record listings '<json array>' (or - for stdin)
  async record() {
    const [kind, json] = argv;
    if (kind === 'listings') {
      const me = loadMe();
      const items = payload(json);
      // a JD read on the way is screened too; its parser loads only when there is one
      const { screenJd, jdRules } = items.some?.((x) => x?.jd_text) ? await import('../../domain/screening/jd.mjs') : {};
      const band = bandOf(me);
      return print(withDb((db) => recordListings(db, items, band, currentRun(), {
        floorFor: floorFor(db, me), screenJd: screenJd && ((l) => screenJd(db, l, jdRules(me, band))),
      })));
    }
    const fns = { application: recordApplication, outreach: recordOutreach, question: recordQuestion };
    if (!fns[kind]) throw new Error('usage: veyro record application|outreach|question|listings <json|->');
    const o = { run: currentRun(), ...payload(json) };
    print({ id: withDb((db) => {
      const id = fns[kind](db, o);
      if (kind === 'application') logRun(db, 'progress', `${o.status}: ${o.role} at ${o.company}${o.notes ? `: ${o.notes}` : ''}`);
      return id;
    }) });
  },


  // veyro cards <board> --script          the page script that reads a results page into card lines
  // veyro cards <board> - <<'EOF' ...     judge those lines by code, store them, print the ones worth opening
  async cards() {
    const f = flags(argv);
    const c = await getConnector(argv[0]);
    if (f.script) {
      const script = cardScript(c.descriptor.cards);
      if (!script) throw new Error(`${c.id} has no card script: read the cards as its playbook says`);
      return console.log(script);
    }
    const me = loadMe();
    const cards = parseCards(readFileSync(0, 'utf8'));
    print(withDb((db) => {
      const r = screenCards(db, {
        connector: c.id, cards, runId: currentRun(),
        urlOf: (ref) => cardUrl(c.descriptor.cards, ref, c.descriptor.site.home),
        dateOf: (ref) => cardDate(c.descriptor.cards, ref),
        judgeWith: { band: bandOf(me), targeting: targetingFrom(me), minimumInr: floorFor(db, me)(c.id) },
      });
      const skipped = Object.entries(r.skipped).map(([k, n]) => `${n} ${k}`).join(', ');
      logRun(db, 'progress', `${c.label}: read ${r.read} jobs, ${r.open.length} worth opening${skipped ? ` (skipped: ${skipped})` : ''}`);
      return r;
    }));
  },


  // claims that were never confirmed: verify each on the board first
  pending() {
    print(withDb((db) => pending(db)));
  },


  // veyro set-status <application id> <Responded|Interview|Offer|Rejected|...> [note]
  'set-status'() {
    print(withDb((db) => setStatus(db, argv[0], argv[1], argv[2] ?? null)));
  },


  // veyro apps [--status Applied] [--company X] [--limit 50]   the tracker
  apps() {
    const f = flags(argv);
    const where = [];
    const args = [];
    if (f.status) { where.push('a.status = ?'); args.push(f.status); }
    if (f.company) { where.push('a.company_name LIKE ?'); args.push(`%${f.company}%`); }
    print(withDb((db) => db.prepare(`SELECT a.id, a.company_name AS company, a.role, a.status, a.connector, a.channel,
        a.applied_at, a.interview_at, a.score, l.url, a.notes FROM applications a LEFT JOIN listings l ON l.id = a.listing_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY COALESCE(a.applied_at, a.created_at) DESC LIMIT ?`).all(...args, Number(f.limit ?? 50))));
  },


  // veyro doc put --kind report|jd|cover_letter|other --title T --file F [--listing ID] [--application ID]
  // veyro doc list [--kind K] [--application ID] | veyro doc get <id> [--out file]
  doc() {
    const [action, id] = argv;
    const f = flags(argv.slice(1));
    withDb((db) => {
      if (action === 'put') {
        const buf = readFileSync(f.file);
        const binary = /\.(pdf|png|jpe?g)$/i.test(f.file);
        const mime = binary ? (f.file.endsWith('.pdf') ? 'application/pdf' : 'image/png') : 'text/markdown';
        print({ id: putDocument(db, { kind: f.kind, title: f.title ?? f.file, mime, content: binary ? buf : buf.toString('utf8'),
          source_path: f.file, listing_id: f.listing ? Number(f.listing) : null, application_id: f.application ? Number(f.application) : null }) });
      } else if (action === 'list') {
        const where = [];
        const args = [];
        if (f.kind) { where.push('kind = ?'); args.push(f.kind); }
        if (f.application) { where.push('application_id = ?'); args.push(Number(f.application)); }
        print(db.prepare(`SELECT id, kind, title, mime, size_bytes, listing_id, application_id, created_at FROM documents
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT 100`).all(...args));
      } else if (action === 'get') {
        const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(id));
        if (!d) throw new Error(`no document ${id}`);
        if (f.out) {
          writeFileSync(f.out, d.content_blob ?? d.content_text);
          console.log(f.out);
        } else if (d.content_text) console.log(d.content_text);
        else throw new Error('binary document: pass --out <file>');
      } else throw new Error('usage: veyro doc put|list|get');
    });
  },


  // veyro queue [--connector c] [--region india|remote|abroad] [--priority must_apply] [--limit n]
  queue() {
    const f = flags(argv);
    print(withDb((db) => queue(db, { ...f, limit: f.limit ? Number(f.limit) : 25 })));
  },
});
