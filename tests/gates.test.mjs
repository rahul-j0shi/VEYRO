import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { claim, confirm, pending, stop, go, startApplyRun, setSetting } from '../src/domain/applications/gates.mjs';
import { recordApplication } from '../src/domain/applications/tracker.mjs';

const freshDb = () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  setSetting(db, 'min_gap_seconds', '0');
  return db;
};
const job = (run, n, extra = {}) => ({ run, company: `Co${n}`, role: 'Backend Engineer', connector: 'hirist', url: `https://x.test/${n}`, ...extra });

test('claim -> confirm is the only path to Applied for flows', () => {
  const db = freshDb();
  const run = startApplyRun(db);
  const c = claim(db, job(run, 1));
  assert.equal(c.ok, true);
  assert.throws(() => confirm(db, c.application, { status: 'Applied' }), /confirmation text/);
  assert.equal(confirm(db, c.application, { status: 'Applied', confirmation: 'Applied to "Backend Engineer"', answers: { notice: '60' } }).status, 'Applied');
  assert.throws(() => confirm(db, c.application, { status: 'Applied', confirmation: 'x' }), /not Submitting/);
  assert.throws(() => recordApplication(db, { company: 'Z', role: 'R', status: 'Applied' }), /claim/);
  const row = db.prepare('SELECT status, answers_json, applied_at FROM applications WHERE id = ?').get(c.application);
  assert.equal(row.status, 'Applied');
  assert.deepEqual(JSON.parse(row.answers_json), { notice: '60' });
  assert.ok(row.applied_at);
});

test('a pending claim blocks a second submit to the same URL', () => {
  const db = freshDb();
  const run = startApplyRun(db);
  assert.equal(claim(db, job(run, 1)).ok, true);
  const again = claim(db, job(run, 1));
  assert.equal(again.ok, false);
  assert.match(again.reasons.join(), /Submitting/);
  assert.equal(pending(db).length, 1);
});

test('per-run cap per board', () => {
  const db = freshDb();
  const run = startApplyRun(db, { caps: { default: 2, linkedin: 1 } });
  assert.equal(claim(db, job(run, 1)).ok, true);
  assert.equal(claim(db, job(run, 2)).ok, true);
  const third = claim(db, job(run, 3));
  assert.equal(third.ok, false);
  assert.match(third.reasons.join(), /cap reached for hirist/);
  assert.equal(claim(db, job(run, 4, { connector: 'linkedin' })).ok, true);
  assert.equal(claim(db, job(run, 5, { connector: 'linkedin' })).ok, false);
});

test('daily cap holds across runs', () => {
  const db = freshDb();
  setSetting(db, 'cap_per_day:hirist', '2');
  assert.equal(claim(db, job(startApplyRun(db), 1)).ok, true);
  assert.equal(claim(db, job(startApplyRun(db), 2)).ok, true);
  const r = claim(db, job(startApplyRun(db), 3));
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /daily cap 2/);
});

test('pacing asks to wait instead of refusing', () => {
  const db = freshDb();
  setSetting(db, 'min_gap_seconds', '60');
  const run = startApplyRun(db);
  const t = Date.parse('2026-12-12T10:00:00Z');
  assert.equal(claim(db, job(run, 1), t).ok, true);
  const r = claim(db, job(run, 2), t + 20_000);
  assert.equal(r.ok, false);
  assert.equal(r.retry_after_seconds, 40);
  assert.equal(claim(db, job(run, 2), t + 61_000).ok, true);
});

test('kill switch blocks every claim until go', () => {
  const db = freshDb();
  const run = startApplyRun(db);
  stop(db, 'testing');
  const r = claim(db, job(run, 1));
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /kill switch is on: testing/);
  go(db);
  assert.equal(claim(db, job(run, 1)).ok, true);
});

test('dry runs never record Applied and do not block a real run later', () => {
  const db = freshDb();
  const dry = startApplyRun(db, { dryRun: true });
  const c = claim(db, job(dry, 1));
  assert.equal(c.dry_run, true);
  assert.throws(() => confirm(db, c.application, { status: 'Applied', confirmation: 'x' }), /dry run/);
  confirm(db, c.application, { status: 'DryRun' });
  assert.equal(claim(db, job(startApplyRun(db), 1)).ok, true);
});

test('company cooldown counts pending claims too', () => {
  const db = freshDb();
  const run = startApplyRun(db);
  assert.equal(claim(db, job(run, 1, { company: 'Acme' })).ok, true);
  const r = claim(db, job(run, 2, { company: 'Acme', role: 'Senior Backend Engineer' }));
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /within 30 days/);
});

test('a board with a weekly limit refuses past it (YC: 5 a week)', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'w.db'));
  setSetting(db, 'min_gap_seconds', '0');
  const run = startApplyRun(db, { caps: { default: 20 } });
  const t0 = Date.parse('2026-12-13T09:00:00Z');
  for (let i = 0; i < 5; i++) {
    const c = claim(db, { run, company: `Co${i}`, role: `Role ${i}`, connector: 'yc', url: `https://x.test/${i}` }, t0 + i * 60_000);
    assert.equal(c.ok, true, JSON.stringify(c));
    confirm(db, c.application, { status: 'Applied', confirmation: 'Applied' });
  }
  const sixth = claim(db, { run, company: 'Co6', role: 'Role 6', connector: 'yc', url: 'https://x.test/6' }, t0 + 10 * 60_000);
  assert.equal(sixth.ok, false);
  assert.match(sixth.reasons.join(), /allows 5 a week/);
  const otherBoard = claim(db, { run, company: 'Co7', role: 'Role 7', connector: 'wellfound', url: 'https://x.test/7' }, t0 + 11 * 60_000);
  assert.equal(otherBoard.ok, true);
});
