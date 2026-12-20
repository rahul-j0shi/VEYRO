import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { startUiRun, stopUiRun, reapDeadRuns, kindFor } from '../src/pipelines/agent.mjs';
import { ask } from '../src/domain/inbox/index.mjs';
import { setLogin } from '../src/libs/platform-signin/index.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const agentRow = (db, pid) => Number(db.prepare(`INSERT INTO runs (pipeline, started_at, kind, pid, status) VALUES ('apply', '2026-01-01', 'agent', ?, 'running')`).run(pid).lastInsertRowid);
const DEAD_PID = 2 ** 22 + 12345; // above Linux's pid_max default, never a live process

test('start validates the pipeline and the boards', () => {
  const db = freshDb();
  assert.throws(() => startUiRun(db, 'import'), /can't start "import"/);
  assert.throws(() => startUiRun(db, 'apply', { boards: ['not-a-board'] }), /at least one board/);
});

test('a board marked signed out cannot be scanned or applied to', () => {
  const db = freshDb();
  setLogin(db, 'naukri', 'out', { detail: 'redirected to login' });
  setLogin(db, 'linkedin', 'out');
  assert.throws(() => startUiRun(db, 'apply', { boards: ['naukri', 'linkedin'] }), /not signed in to naukri, linkedin, so it can't scan & apply/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM runs').get().n, 0);
});

test('only one agent run at a time', () => {
  const db = freshDb();
  const id = agentRow(db, process.pid);
  assert.throws(() => startUiRun(db, 'apply', { boards: ['naukri'] }), new RegExp(`run ${id} is still going`));
});

test('a run whose process died is closed as failed', () => {
  const db = freshDb();
  const dead = agentRow(db, DEAD_PID);
  const alive = agentRow(db, process.pid);
  reapDeadRuns(db);
  assert.equal(db.prepare('SELECT status FROM runs WHERE id = ?').get(dead).status, 'failed');
  assert.equal(db.prepare('SELECT status FROM runs WHERE id = ?').get(alive).status, 'running');
});

test('stopping a run expires its waiting prompts', () => {
  const db = freshDb();
  const id = agentRow(db, DEAD_PID);
  const p = ask(db, { run: id, kind: 'action', text: 'Solve the CAPTCHA' });
  assert.equal(stopUiRun(db, id).status, 'failed');
  assert.equal(db.prepare('SELECT status FROM prompts WHERE id = ?').get(p).status, 'expired');
  assert.equal(stopUiRun(db, id).status, 'failed');
});

test('a scan of a Chrome board is a Claude session; code sources stay code', () => {
  assert.equal(kindFor('find', { connector: 'cutshort' }), 'agent');
  assert.equal(kindFor('find', { connector: 'naukri' }), 'agent');
  assert.equal(kindFor('find', { connector: 'ats' }), 'cli');
  assert.equal(kindFor('find', { connector: 'yc' }), 'cli');
  assert.equal(kindFor('find', {}), 'cli');
  assert.equal(kindFor('apply', { boards: ['yc'] }), 'agent');
  const db = freshDb();
  assert.throws(() => startUiRun(db, 'find', { connector: 'nope' }), /unknown board/);
});
