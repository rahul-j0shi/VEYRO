import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { getLogin, setLogin, signedOut, parseCheck, checkPrompt } from '../core/logins.mjs';

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  return db;
}

test('a board starts unknown, then holds what was recorded', () => {
  const db = freshDb();
  assert.equal(getLogin(db, 'naukri').state, 'unknown');
  setLogin(db, 'naukri', 'out', { detail: 'redirected to /nlogin/login', by: 'check' });
  const l = getLogin(db, 'naukri');
  assert.equal(l.state, 'out');
  assert.equal(l.by, 'check');
  assert.match(l.detail, /nlogin/);
  setLogin(db, 'naukri', 'in');
  assert.equal(getLogin(db, 'naukri').state, 'in');
});

test('only in and out can be recorded', () => {
  assert.throws(() => setLogin(freshDb(), 'naukri', 'maybe'), /one of in, out/);
});

test('signed-out boards are the ones a run leaves out; unknown ones stay in', () => {
  const db = freshDb();
  setLogin(db, 'naukri', 'out');
  setLogin(db, 'linkedin', 'in');
  assert.deepEqual(signedOut(db, ['naukri', 'linkedin', 'cutshort']), ['naukri']);
});

test('the check reply is parsed line by line', () => {
  const r = parseCheck('LOGIN naukri OUT redirected to login\nnoise\nLOGIN linkedin IN feed shows name\nLOGIN cutshort UNSURE page did not load');
  assert.deepEqual(r.naukri, { state: 'out', detail: 'redirected to login' });
  assert.equal(r.linkedin.state, 'in');
  assert.equal(r.cutshort.state, 'unsure');
  assert.match(checkPrompt([{ id: 'yc', url: 'https://www.workatastartup.com/companies' }]), /yc https:\/\/www\.workatastartup\.com\/companies/);
});

test('every board that needs a sign-in has a page to check it on', async () => {
  const { loadConnectors } = await import('../core/registry.mjs');
  for (const c of (await loadConnectors()).values()) {
    if (c.requiresLogin) assert.ok(c.loginCheckUrl, `${c.id} has no loginCheckUrl`);
  }
});
