import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, upsertListing } from '../src/db/index.mjs';
import { runBrief, compact, profileFacts, skillText } from '../src/pipelines/brief.mjs';
import { startApplyRun, claim, confirm, remaining, runSummary, setSetting } from '../src/domain/applications/gates.mjs';
import { recordApplication } from '../src/domain/applications/tracker.mjs';
import { backup, dailyBackup } from '../src/db/backup.mjs';
import uplers from '../connectors/uplers/index.mjs';
import cutshort from '../connectors/cutshort/index.mjs';
import instahyre from '../connectors/instahyre/index.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const me = {
  identity: { full_name: 'Asha Rao', father_name: 'ASK', middle_name: null },
  targets: { roles: ['Backend Engineer'], experience_band: { min: 2, max: 3 } },
  experience: { full_time_start: '2024-01-01' }, notice: { contractual_days: 30 }, compensation: { minimum_lpa: 10 },
  eeo_and_sensitive: { policy: 'never answer' },
};
const runRow = (db, id) => db.prepare('SELECT * FROM runs WHERE id = ?').get(id);

test('the brief carries what a session used to look up, in one read', () => {
  const db = freshDb();
  const id = startApplyRun(db, { caps: { default: 3 }, dryRun: true });
  upsertListing(db, { connector: 'uplers', url: 'https://platform.uplers.com/talent/all-opportunities?activeJob=1', title: 'Backend Engineer', company_name: 'Acme', status: 'fit', posted_at: '2026-12-20' });
  const old = startApplyRun(db);
  const c = claim(db, { run: old, company: 'Beta', role: 'Data Engineer', connector: 'uplers', url: 'https://x.test/1' });
  const b = runBrief(db, { runId: id, connectors: [uplers], me });
  assert.match(b, /DRY RUN/);
  assert.match(b, new RegExp(`application ${c.application}: Data Engineer at Beta`));
  assert.match(b, /Can still submit: 3 \(this run\)/);
  assert.match(b, /2026-12-20 \| Backend Engineer \| Acme/);
  assert.match(b, /Unknown .*identity\.father_name/);
  assert.match(b, /readCardsInPage/);
  assert.match(b, /# Uplers/, 'one board: its playbook is included');
  assert.ok(!b.includes('never answer'), 'sensitive answers stay out of the brief');
});

test('with several boards the playbooks are named, not included; a stopped VEYRO says so first', () => {
  const db = freshDb();
  setSetting(db, 'kill', 'testing');
  const b = runBrief(db, { runId: startApplyRun(db), connectors: [uplers, cutshort, instahyre], me });
  assert.match(b, /VEYRO IS STOPPED \(testing\)/);
  assert.match(b, /Playbook: connectors\/cutshort\/flows\/board\.md/);
  assert.ok(!b.includes('# Uplers ('));
});

test('empty and unanswered fields are dropped from the facts', () => {
  assert.deepEqual(compact({ a: null, b: 'ASK', c: { d: null }, e: [1, 'ASK'], f: false, g: 0 }), { e: [1], f: false, g: 0 });
  const { facts, ask } = profileFacts(me, new Date('2026-01-01'));
  assert.deepEqual(facts.identity, { full_name: 'Asha Rao' });
  assert.equal(facts.computed.earliest_start, '2026-01-31');
  assert.deepEqual(ask, ['identity.father_name']);
});

test('what a board has left is its tightest limit', () => {
  const db = freshDb();
  const id = startApplyRun(db, { caps: { default: 9 } });
  assert.deepEqual(remaining(db, runRow(db, id), 'yc'), { left: 5, limit: '7 days' });
  claim(db, { run: id, company: 'A', role: 'Backend Engineer', connector: 'yc', url: 'https://x.test/1' });
  assert.equal(remaining(db, runRow(db, id), 'yc').left, 4);
});

test("a run's totals come from the records", () => {
  const db = freshDb();
  const id = startApplyRun(db);
  const c = claim(db, { run: id, company: 'A', role: 'Backend Engineer', connector: 'uplers', url: 'https://x.test/1' });
  confirm(db, c.application, { status: 'Applied', confirmation: 'Application Submitted Successfully' });
  recordApplication(db, { run: id, company: 'B', role: 'Data Engineer', status: 'NeedsInput', connector: 'uplers', url: 'https://x.test/2' });
  upsertListing(db, { connector: 'uplers', url: 'https://x.test/3', title: 'X', status: 'skip' }, id);
  assert.deepEqual(runSummary(db, id), { boards: { uplers: { Applied: 1, NeedsInput: 1, new_jobs: 1, skipped: 1 } } });
});

test('a skill can go into a prompt without its front matter', () => {
  const t = skillText('veyro-apply');
  assert.match(t, /^# VEYRO apply/);
  assert.throws(() => skillText('nope'), /no skill/);
});

test('backups: one automatic copy a day, and copies made by hand are never counted or pruned', () => {
  const db = freshDb();
  const dir = mkdtempSync(join(tmpdir(), 'veyro-b-'));
  const mine = join(dir, 'veyro-pre-migration-002.db');
  writeFileSync(mine, 'x');
  utimesSync(mine, new Date('2020-01-01'), new Date('2020-01-01'));
  assert.ok(dailyBackup(db, { dir }));
  assert.equal(dailyBackup(db, { dir }), null, 'the hand-made copy sorts last but is not the latest backup');
  for (let i = 1; i <= 3; i++) writeFileSync(join(dir, `veyro-2026-01-0${i}T00-00-00-000Z.db`), 'x');
  backup(db, { dir, keep: 2 });
  const left = readdirSync(dir);
  assert.equal(left.length, 3);
  assert.ok(left.includes('veyro-pre-migration-002.db'));
});
