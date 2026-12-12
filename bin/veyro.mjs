#!/usr/bin/env node
import { openDb } from '../core/db.mjs';
import { loadConnectors } from '../core/registry.mjs';
import { isAgentStep } from '../core/connector.mjs';
import { loadMe, experience, unknowns } from '../core/profile.mjs';

const [cmd, ...args] = process.argv.slice(2);

const commands = {
  init() {
    openDb().close();
    console.log('veyro.db ready');
  },

  status() {
    const db = openDb();
    const tables = ['companies', 'people', 'listings', 'screenings', 'applications', 'outreach', 'documents', 'resume_variants', 'runs'];
    for (const t of tables) {
      console.log(`${t.padEnd(16)} ${db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n}`);
    }
    const me = loadMe();
    const x = experience(me);
    console.log(`\nprofile          ${me.identity.full_name}, ${x.text} full-time (${x.decimal})`);
    const ask = unknowns(me);
    if (ask.length) console.log(`still ASK        ${ask.join(', ')}`);
    db.close();
  },

  async connectors() {
    for (const c of (await loadConnectors()).values()) {
      const steps = c.steps.map((s) => (isAgentStep(c[s]) ? `${s}:${c[s].actor}` : `${s}:code`)).join('  ');
      console.log(`${c.id.padEnd(12)} resume=${c.resumeMode.padEnd(15)} ${steps}`);
    }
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
await run(...args);
