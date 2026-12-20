import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { setSetting } from '../src/db/settings.mjs';
import { resolveBudget, setBudget, registerBoardBudgets, quietWindow, jitterSeconds, listBudgets } from '../src/domain/budgets/index.mjs';
import { loadConfig } from '../src/config/index.mjs';
import { claim, startApplyRun } from '../src/domain/applications/gates.mjs';
import { recordOutreach } from '../src/domain/applications/tracker.mjs';
import { claimOutreach, confirmOutreach, draftOutreach, BudgetError } from '../src/domain/outreach/index.mjs';

const dir = () => mkdtempSync(join(tmpdir(), 'veyro-'));
const freshDb = () => openDb(join(dir(), 'test.db'));
const noConfig = loadConfig({ fresh: true });

test('lookup order: setting, legacy setting, config, connector default, global, system default', () => {
  const db = freshDb();
  const cfgFile = join(dir(), 'veyro.config.yml');
  writeFileSync(cfgFile, 'budgets:\n  global:\n    applications.per-day: 25\n  boards:\n    hirist:\n      applications.per-day: 18\n');
  const config = loadConfig({ fresh: true, path: cfgFile });

  assert.deepEqual(resolveBudget(db, 'applications.per-day', 'shine', { config: noConfig }), { key: 'applications.per-day', scope: 'shine', value: 30, source: 'system default' });
  assert.equal(resolveBudget(db, 'applications.per-day', 'shine', { config }).value, 25);
  assert.equal(resolveBudget(db, 'applications.per-day', 'hirist', { config }).source, 'config');
  setSetting(db, 'cap_per_day:hirist', '9');
  assert.equal(resolveBudget(db, 'applications.per-day', 'hirist', { config }).value, 9);
  setBudget(db, 'applications.per-day', '7', 'hirist');
  assert.deepEqual(resolveBudget(db, 'applications.per-day', 'hirist', { config }), { key: 'applications.per-day', scope: 'hirist', value: 7, source: 'setting' });
  setBudget(db, 'applications.per-day', '', 'hirist'); // clears the new and the legacy key
  assert.equal(resolveBudget(db, 'applications.per-day', 'hirist', { config }).value, 18);
});

test('connector limits sit between the board settings and the global value; off means no limit', () => {
  const db = freshDb();
  assert.equal(resolveBudget(db, 'applications.per-week', 'yc', { config: noConfig }).value, 5);
  assert.equal(resolveBudget(db, 'applications.per-week', 'hirist', { config: noConfig }).value, null);
  const undo = registerBoardBudgets('hirist', { 'applications.per-week': 40 });
  assert.equal(resolveBudget(db, 'applications.per-week', 'hirist', { config: noConfig }).source, 'connector default');
  undo();
  assert.equal(resolveBudget(db, 'applications.per-week', 'hirist', { config: noConfig }).value, null);
  setBudget(db, 'applications.per-week', 'off', 'yc');
  assert.equal(resolveBudget(db, 'applications.per-week', 'yc', { config: noConfig }).value, null);
  assert.throws(() => setBudget(db, 'applications.per-day', 'lots', 'hirist'), /not a number/);
  assert.throws(() => setBudget(db, 'outreach.per-day', 3), /needs a channel/);
  assert.throws(() => resolveBudget(db, 'nope'), /unknown budget/);
});

test('a total daily cap across boards', () => {
  const db = freshDb();
  setBudget(db, 'applications.min-gap-seconds', '0');
  setBudget(db, 'applications.total-per-day', '2');
  const run = startApplyRun(db);
  const job = (n, connector) => ({ run, company: `Co${n}`, role: 'Engineer', connector, url: `https://x.test/${n}` });
  assert.equal(claim(db, job(1, 'hirist')).ok, true);
  assert.equal(claim(db, job(2, 'linkedin')).ok, true);
  const r = claim(db, job(3, 'indeed'));
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /across all boards .*total daily cap 2/);
});

test('mail cadence: per-hour cap asks to wait until the oldest send in the hour ages out', () => {
  const db = freshDb();
  setBudget(db, 'outreach.min-gap-seconds', '0', 'email');
  setBudget(db, 'outreach.per-hour', '2', 'email');
  const t = Date.parse('2026-12-20T10:00:00Z');
  const send = (n, at) => {
    const id = recordOutreach(db, { kind: 'email_cold', target: `p${n}@x.test`, subject: 's', body: 'b', status: 'drafted' });
    const c = claimOutreach(db, id, at);
    if (c.ok) confirmOutreach(db, id, { status: 'sent' });
    return c;
  };
  assert.equal(send(1, t).ok, true);
  db.prepare("UPDATE outreach SET sent_at = ? WHERE target_address = 'p1@x.test'").run(new Date(t).toISOString());
  assert.equal(send(2, t + 60_000).ok, true);
  db.prepare("UPDATE outreach SET sent_at = ? WHERE target_address = 'p2@x.test'").run(new Date(t + 60_000).toISOString());
  const r = send(3, t + 120_000);
  assert.equal(r.ok, false);
  assert.equal(r.retry_after_seconds, 3480);
  assert.match(r.reasons.join(), /outreach.per-hour 2/);
});

test('quiet hours stop sending; the window may cross midnight', () => {
  assert.deepEqual(quietWindow('22:00-08:00', Date.parse('2026-12-20T23:30:00Z'), 'UTC'), { quiet: true, endsInSeconds: 8.5 * 3600 });
  assert.equal(quietWindow('22:00-08:00', Date.parse('2026-12-20T12:00:00Z'), 'UTC').quiet, false);
  assert.equal(quietWindow('22:00-08:00', Date.parse('2026-12-20T17:00:00Z'), 'Asia/Kolkata').quiet, true); // 22:30 IST
  const db = freshDb();
  setBudget(db, 'outreach.quiet-hours', '00:00-23:59', 'email');
  const id = recordOutreach(db, { kind: 'email_cold', target: 'q@x.test', subject: 's', body: 'b', status: 'drafted' });
  assert.match(claimOutreach(db, id).reasons.join(), /quiet hours/);
});

test('jitter is stable per message and within bounds', () => {
  assert.equal(jitterSeconds(30, 'outreach:7'), jitterSeconds(30, 'outreach:7'));
  for (let i = 0; i < 50; i++) assert.ok(jitterSeconds(30, `outreach:${i}`) <= 30);
  assert.equal(jitterSeconds(0, 'x'), 0);
});

test('drafts.per-day caps new drafts, not rewrites of an existing one', () => {
  const db = freshDb();
  setBudget(db, 'drafts.per-day', '1');
  const a = recordOutreach(db, { kind: 'email_cold', target: 'a@x.test', subject: 's', body: 'b', status: 'drafted' });
  assert.throws(() => recordOutreach(db, { kind: 'email_cold', target: 'b@x.test', subject: 's', body: 'b', status: 'drafted' }), BudgetError);
  const lead = recordOutreach(db, { kind: 'email_application', target: 'c@x.test', body: 'lead', status: 'needs_you' });
  assert.throws(() => draftOutreach(db, lead, { subject: 's', body: 'b' }), /drafts.per-day 1/);
  assert.equal(draftOutreach(db, a, { subject: 's2', body: 'b2' }).status, 'drafted');
});

test('listBudgets shows every key with its source', () => {
  const db = freshDb();
  const rows = listBudgets(db, { boards: ['hirist'], config: noConfig });
  assert.ok(rows.find((r) => r.key === 'outreach.per-hour' && r.scope === 'email' && r.value === 8));
  assert.ok(rows.find((r) => r.key === 'applications.per-day' && r.scope === 'hirist' && r.source === 'system default'));
});

test('boards whose terms ban automation default to a human pace', () => {
  const db = freshDb();
  assert.deepEqual(resolveBudget(db, 'applications.per-day', 'linkedin', { config: noConfig }), { key: 'applications.per-day', scope: 'linkedin', value: 10, source: 'connector default' });
  assert.equal(resolveBudget(db, 'applications.min-gap-seconds', 'naukri', { config: noConfig }).value, 60);
  assert.equal(resolveBudget(db, 'fetch.per-run', 'himalayas', { config: noConfig }).value, 20);
});
