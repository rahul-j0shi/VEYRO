import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from '../src/config/paths.mjs';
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

test('a run with no process of its own is closed a day after its last sign of life', () => {
  const db = freshDb();
  const add = (started) => Number(db.prepare(`INSERT INTO runs (pipeline, started_at, status) VALUES ('apply', ?, 'running')`).run(started).lastInsertRowid);
  const at = Date.parse('2026-12-23T12:00:00Z');
  const old = add('2026-12-20T00:00:00.000Z');
  const busy = add('2026-12-20T00:00:00.000Z');
  db.prepare(`INSERT INTO run_events (run_id, at, level, text) VALUES (?, '2026-12-23T11:00:00.000Z', 'progress', 'x')`).run(busy);
  const recent = add('2026-12-23T09:00:00.000Z');
  assert.deepEqual(reapDeadRuns(db, at), [old]);
  assert.deepEqual([old, busy, recent].map((id) => db.prepare('SELECT status FROM runs WHERE id = ?').get(id).status), ['failed', 'running', 'running']);
  assert.equal(db.prepare('SELECT finished_at FROM runs WHERE id = ?').get(old).finished_at, '2026-12-20T00:00:00.000Z', 'it ended when it went quiet');
});

test('a closed run stays closed: a session that outlived it cannot finish it as ok', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db');
  const db = openDb(file);
  const id = agentRow(db, DEAD_PID);
  reapDeadRuns(db);
  const finish = (run) => spawnSync(process.execPath, ['bin/veyro.mjs', 'run', 'finish', String(run), 'ok'], { cwd: REPO_ROOT, env: { ...process.env, VEYRO_DB: file }, encoding: 'utf8' });
  const r = finish(id);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /already closed \(failed\)/);
  assert.equal(db.prepare('SELECT status FROM runs WHERE id = ?').get(id).status, 'failed');
  assert.match(finish(9999).stderr, /no run 9999/);
});

test('commands started side by side after an update all open the database', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db');
  const open = () => new Promise((done) => {
    const c = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', `import { openDb } from ${JSON.stringify(join(REPO_ROOT, 'src/db/index.mjs'))}; openDb(${JSON.stringify(file)}).close();`], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => done(code === 0 ? 'ok' : err));
  });
  assert.deepEqual(await Promise.all([open(), open(), open(), open(), open()]), ['ok', 'ok', 'ok', 'ok', 'ok']);
});

test('starting a run closes dead ones first, so only a live run blocks it', () => {
  const db = freshDb();
  const dead = agentRow(db, DEAD_PID);
  const alive = agentRow(db, process.pid); // keeps the start refused: this test must never spawn a worker
  assert.throws(() => startUiRun(db, 'reachout', { mode: 'draft' }), new RegExp(`run ${alive} is still going`));
  assert.equal(db.prepare('SELECT status FROM runs WHERE id = ?').get(dead).status, 'failed');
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
