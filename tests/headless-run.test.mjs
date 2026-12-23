import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openDb } from '../src/db/index.mjs';
import { startApplyRun } from '../src/domain/applications/gates.mjs';
import { claudeArgs, claudeEnv } from '../src/libs/platform-agent/index.mjs';

const ROOT = new URL('..', import.meta.url).pathname;

test('claudeArgs streams JSON and routes permission prompts to VEYRO', () => {
  const a = claudeArgs({ prompt: 'do it', model: 'm', effort: 'medium', chrome: true, rulesFile: '/r.txt', mcpConfig: '/m.json', allowed: ['Read'], denied: ['Read(./.env)'], maxTurns: 50, maxBudgetUsd: 3, resume: 'sess' });
  assert.deepEqual(a.slice(0, 5), ['-p', 'do it', '--output-format', 'stream-json', '--verbose']);
  for (const pair of [['--resume', 'sess'], ['--permission-prompt-tool', 'mcp__veyro__approve'], ['--max-turns', '50'], ['--max-budget-usd', '3'], ['--disallowedTools', 'Read(./.env)']]) {
    assert.equal(a[a.indexOf(pair[0]) + 1], pair[1], pair[0]);
  }
  assert.ok(a.includes('--chrome'));
  assert.ok(!claudeArgs({ prompt: 'x' }).includes('--chrome'));
  assert.ok(!a.includes('--strict-mcp-config'));
  const lean = claudeArgs({ prompt: 'x', chrome: true, lean: true, mcpConfig: '/m.json' });
  assert.ok(lean.includes('--strict-mcp-config') && lean.includes('--disable-slash-commands') && lean.includes('--mcp-config') && lean.includes('--chrome'));
  assert.equal(lean[lean.indexOf('--setting-sources') + 1], 'project');
});

test('the Claude Code process never inherits VEYRO mail credentials, and keeps the user own setup', () => {
  const env = claudeEnv({ PATH: '/bin', GMAIL_USER: 'a', GMAIL_APP_PASSWORD: 'b', ANTHROPIC_API_KEY: 'user-chose-this', HOME: '/h' }, { VEYRO_RUN: '7' });
  assert.equal(env.GMAIL_USER, undefined);
  assert.equal(env.GMAIL_APP_PASSWORD, undefined);
  assert.equal(env.ANTHROPIC_API_KEY, 'user-chose-this'); // the user's own Claude Code sign-in choice, untouched
  assert.equal(env.VEYRO_RUN, '7');
});

test('a headless run streams into run events and closes the run with cost, turns and session', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyro-'));
  const dbPath = join(dir, 'test.db');
  const db = openDb(dbPath);
  const id = startApplyRun(db, { caps: { default: 2 }, dryRun: true });
  db.prepare(`UPDATE runs SET kind = 'agent', params_json = ? WHERE id = ?`).run(JSON.stringify({ boards: ['naukri'], cap: 2, dryRun: true }), id);
  db.close();
  const record = join(dir, 'claude-call.json');
  const r = spawnSync(process.execPath, [join(ROOT, 'src/pipelines/agent-worker.mjs'), String(id)], {
    cwd: ROOT,
    env: { ...process.env, VEYRO_DB: dbPath, VEYRO_DATA: dir, VEYRO_PROFILE: join(ROOT, 'profile.example'), VEYRO_CLAUDE_BIN: join(ROOT, 'tests/fixtures/fake-claude.mjs'), FAKE_CLAUDE_RECORD: record, VEYRO_TEST_SKIP_PREFLIGHT: '1', GMAIL_APP_PASSWORD: 'secret' },
    encoding: 'utf8', timeout: 30000,
  });
  assert.equal(r.status, 0, r.stderr);
  const call = JSON.parse(readFileSync(record, 'utf8'));
  assert.ok(call.args.includes('--chrome'));
  assert.ok(call.args.includes('mcp__veyro__approve'));
  assert.ok(!call.env.includes('GMAIL_APP_PASSWORD'));
  const db2 = openDb(dbPath);
  const run = db2.prepare('SELECT * FROM runs WHERE id = ?').get(id);
  assert.equal(run.status, 'ok');
  assert.equal(run.session_id, 's-1');
  assert.equal(run.launcher, 'headless');
  assert.ok(Math.abs(run.cost_usd - 0.4213) < 1e-9);
  const events = db2.prepare('SELECT level, text FROM run_events WHERE run_id = ? ORDER BY id').all(id).map((e) => e.text);
  assert.ok(events.includes('Chrome: navigate https://www.naukri.com/mnjuser/homepage'));
  assert.ok(events.some((t) => t.startsWith('Claude Code finished')));
});

test('a headless Chrome run stops early when Claude in Chrome is not connected', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyro-'));
  const dbPath = join(dir, 'test.db');
  const stream = join(dir, 'stream.jsonl');
  writeFileSync(stream, '{"type":"system","subtype":"init","session_id":"s-2","mcp_servers":[{"name":"claude-in-chrome","status":"failed"}]}\n');
  const db = openDb(dbPath);
  const id = startApplyRun(db, { caps: { default: 1 }, dryRun: true });
  db.prepare(`UPDATE runs SET kind = 'agent', params_json = ? WHERE id = ?`).run(JSON.stringify({ boards: ['naukri'], cap: 1, dryRun: true }), id);
  db.close();
  spawnSync(process.execPath, [join(ROOT, 'src/pipelines/agent-worker.mjs'), String(id)], {
    cwd: ROOT, encoding: 'utf8', timeout: 30000,
    env: { ...process.env, VEYRO_DB: dbPath, VEYRO_DATA: dir, VEYRO_PROFILE: join(ROOT, 'profile.example'), VEYRO_CLAUDE_BIN: join(ROOT, 'tests/fixtures/fake-claude.mjs'), FAKE_CLAUDE_STREAM: stream, VEYRO_TEST_SKIP_PREFLIGHT: '1' },
  });
  const db2 = openDb(dbPath);
  const run = db2.prepare('SELECT status, summary_json FROM runs WHERE id = ?').get(id);
  assert.equal(run.status, 'failed');
  const events = db2.prepare('SELECT text FROM run_events WHERE run_id = ?').all(id).map((e) => e.text);
  assert.ok(events.some((t) => /Claude in Chrome isn't connected \(failed\)/.test(t)));
});

