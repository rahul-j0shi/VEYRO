// The CLI is the interface skills and the UI depend on: every command group must load,
// and the commands that need no profile must answer on an empty database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from '../src/config/paths.mjs';

const env = { ...process.env, VEYRO_DB: join(mkdtempSync(join(tmpdir(), 'veyro-cli-')), 'v.db'), NODE_NO_WARNINGS: '1' };
const veyro = (...args) => spawnSync(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...args], { cwd: REPO_ROOT, env, encoding: 'utf8' });

test('every command is listed', () => {
  const r = veyro();
  assert.equal(r.status, 0);
  for (const c of ['init', 'claim', 'confirm', 'budgets', 'outreach', 'email', 'resume', 'find', 'agent', 'doctor', 'import']) assert.match(r.stdout, new RegExp(`\\b${c}\\b`));
  assert.equal(veyro('no-such-command').status, 1);
});

test('commands answer on an empty database', () => {
  assert.equal(veyro('init').status, 0);
  assert.deepEqual(JSON.parse(veyro('queue').stdout), []);
  assert.deepEqual(JSON.parse(veyro('pending').stdout), []);
  assert.ok(JSON.parse(veyro('connectors', '--json').stdout).some((c) => c.id === 'naukri'));
  assert.ok(JSON.parse(veyro('budgets', '--json').stdout).budgets.length > 20);
  assert.match(veyro('budgets', 'set', 'drafts.per-day', '12').stdout, /drafts.per-day = 12 \(setting\)/);
  assert.equal(JSON.parse(veyro('record', 'question', '{"question":"Notice period?"}').stdout).id, 1);
  assert.equal(veyro('check', '--company', 'Acme', '--title', 'Engineer').status, 0);
});

test('lazily loaded command modules resolve', () => {
  // these import their pipeline on first use; a wrong path fails before any network or profile access
  const r = veyro('contacts', 'list', 'nobody');
  assert.doesNotMatch(r.stderr, /Cannot find module/);
  const h = veyro('harvest');
  assert.match(h.stderr, /usage: veyro harvest/);
  assert.doesNotMatch(veyro('cold', 'import', '/nonexistent.json').stderr, /Cannot find module/);
});
