#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { openDb, startRun, finishRun } from '../core/db.mjs';
import { loadConnectors } from '../core/registry.mjs';
import { isAgentStep } from '../core/connector.mjs';
import { loadMe, experience, unknowns } from '../core/profile.mjs';
import { check, recordApplication, recordOutreach, recordQuestion, queue } from '../core/tracker.mjs';

const [cmd, ...argv] = process.argv.slice(2);

// --flag value pairs -> object; bare words -> _
function flags(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) out[args[i].slice(2)] = args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[++i];
    else out._.push(args[i]);
  }
  return out;
}

// JSON payload from an argument, or from stdin when the argument is "-"
const payload = (arg) => JSON.parse(arg === '-' || arg === undefined ? readFileSync(0, 'utf8') : arg);
const print = (v) => console.log(JSON.stringify(v, null, 2));

function withDb(fn) {
  const db = openDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const commands = {
  init() {
    withDb(() => console.log('veyro.db ready'));
  },

  status() {
    withDb((db) => {
      for (const t of ['companies', 'people', 'listings', 'screenings', 'applications', 'outreach', 'documents', 'resume_variants', 'open_questions', 'runs']) {
        console.log(`${t.padEnd(16)} ${db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n}`);
      }
      const q = db.prepare(`SELECT COUNT(*) AS n FROM listings l WHERE status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent'))`).get().n;
      console.log(`\nfit, not applied ${q}`);
    });
    const me = loadMe();
    const x = experience(me);
    console.log(`profile          ${me.identity.full_name}, ${x.text} full-time (${x.decimal})`);
    const ask = unknowns(me);
    if (ask.length) console.log(`still ASK        ${ask.join(', ')}`);
  },

  // Everything a form needs, with today's computed values. Flows read this once per run.
  me() {
    const me = loadMe();
    const x = experience(me);
    const start = new Date(Date.now() + (me.notice?.contractual_days ?? 0) * 86_400_000);
    print({ ...me, computed: { experience: x, earliest_start: start.toISOString().slice(0, 10), today: new Date().toISOString().slice(0, 10) }, ask: unknowns(me) });
  },

  async connectors() {
    for (const c of (await loadConnectors()).values()) {
      const steps = c.steps.map((s) => (isAgentStep(c[s]) ? `${s}:${c[s].actor}` : `${s}:code`)).join('  ');
      console.log(`${c.id.padEnd(12)} resume=${c.resumeMode.padEnd(15)} ${steps}`);
    }
  },

  // veyro check --company X --title Y [--url U] [--email E] [--person P]  -> exit 0 ok, 3 blocked
  check() {
    const f = flags(argv);
    const r = withDb((db) => check(db, f));
    print(r);
    if (!r.ok) process.exitCode = 3;
  },

  // veyro record application|outreach|question '<json>' (or - for stdin)
  record() {
    const [kind, json] = argv;
    const fns = { application: recordApplication, outreach: recordOutreach, question: recordQuestion };
    if (!fns[kind]) throw new Error('usage: veyro record application|outreach|question <json|->');
    print({ id: withDb((db) => fns[kind](db, payload(json))) });
  },

  // veyro run start <pipeline> [connector] | veyro run finish <id> <ok|partial|failed> [json]
  run() {
    const [action, a, b, c] = argv;
    withDb((db) => {
      if (action === 'start') print({ run: startRun(db, a, b ?? null) });
      else if (action === 'finish') finishRun(db, Number(a), b, c ? payload(c) : null);
      else throw new Error('usage: veyro run start <pipeline> [connector] | veyro run finish <id> <status> [json]');
    });
  },

  // veyro queue [--connector c] [--region india|remote|abroad] [--priority must_apply] [--limit n]
  queue() {
    const f = flags(argv);
    print(withDb((db) => queue(db, { ...f, limit: f.limit ? Number(f.limit) : 25 })));
  },

  async import(source, ...rest) {
    if (source !== 'career-ops') throw new Error('usage: veyro import career-ops [path]');
    const { importCareerOps } = await import('../scripts/import-career-ops.mjs');
    await importCareerOps(rest[0]);
  },
};

const run = commands[cmd];
if (!run) {
  console.log(`usage: veyro <${Object.keys(commands).join('|')}>`);
  process.exit(cmd ? 1 : 0);
}
await run(...argv);
