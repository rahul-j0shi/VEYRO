import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { getLogin, setLogin, signedOut, checkPrompt } from '../src/libs/platform-signin/index.mjs';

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

test('the sign-in run records each board through the CLI', () => {
  const p = checkPrompt([{ id: 'yc', url: 'https://www.workatastartup.com/companies' }]);
  assert.match(p, /yc https:\/\/www\.workatastartup\.com\/companies/);
  assert.match(p, /veyro\.mjs login set "<board>=in/);
  assert.doesNotThrow(() => new Function(`return ${p.slice(p.indexOf('(() =>'), p.indexOf('})()') + 4)}`), 'the page script parses');
  assert.match(p, /Never type/);
});

test('every board that needs a sign-in has a page to check it on', async () => {
  const { loadConnectors } = await import('../src/connectors/registry.mjs');
  for (const c of (await loadConnectors()).values()) {
    if (c.requiresLogin) assert.ok(c.loginCheckUrl, `${c.id} has no loginCheckUrl`);
  }
});
