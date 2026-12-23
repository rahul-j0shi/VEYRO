// End-to-end run of the veyro CLI on a throwaway copy of the real DB: the
// commands the skills call, in the order a real day uses them. Nothing touches
// data/veyro.db, Gmail or a job board.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO_ROOT } from '../../src/config/paths.mjs';
import { DEFAULT_DB_PATH } from '../../src/db/index.mjs';

const dir = mkdtempSync(join(tmpdir(), 'veyro-cli-e2e-'));
const DB = join(dir, 'veyro.db');
const env = { ...process.env, VEYRO_DB: DB, GMAIL_USER: '', GMAIL_APP_PASSWORD: '' };

// Runs a command; returns { code, out } and parses JSON output when there is some.
function veyro(...args) {
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...args], { cwd: REPO_ROOT, env, encoding: 'utf8' });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    // not JSON
  }
  return { code: r.status, out: r.stdout, err: r.stderr, json };
}
const q = (sql, ...a) => new DatabaseSync(DB, { readOnly: true }).prepare(sql).get(...a);

before(() => {
  new DatabaseSync(DEFAULT_DB_PATH, { readOnly: true }).exec(`VACUUM INTO '${DB.replace(/'/g, "''")}'`);
  veyro('set', 'min_gap_seconds', '0');
  // the copy carries this week's real YC submits; lift the board's weekly limit so the claim tests run
  veyro('set', 'cap_per_week:yc', '1000');
});
after(() => rmSync(dir, { recursive: true, force: true }));

let run;
let target;

test('status and me work on the copy', () => {
  const s = veyro('status');
  assert.equal(s.code, 0, s.err);
  assert.match(s.out, /listings\s+\d+/);
  const me = veyro('me').json;
  assert.ok(me.computed.experience.months > 0);
  assert.match(me.computed.earliest_start, /^\d{4}-\d{2}-\d{2}$/);
});

test('queue hands out a fit listing and check clears it', () => {
  const [first] = veyro('queue', '--limit', '1').json;
  assert.ok(first?.url, 'queue is empty');
  target = first;
  const c = veyro('check', '--company', first.company ?? 'x', '--title', first.title, '--url', first.url);
  assert.equal(c.code, 0, c.out);
});

test('a dry-run apply: claim, refuse Applied, confirm DryRun with answers', () => {
  const r = veyro('run', 'start', 'apply', '--cap', '1', '--dry-run').json;
  run = r.run;
  assert.equal(r.dry_run, true);
  const claim = veyro('claim', JSON.stringify({ run, company: target.company ?? 'x', role: target.title, connector: target.connector, url: target.url }));
  assert.equal(claim.code, 0, claim.out + claim.err);
  assert.equal(claim.json.dry_run, true);
  const id = claim.json.application;

  assert.equal(veyro('pending').json.length, 1);
  const bad = veyro('confirm', String(id), JSON.stringify({ status: 'Applied', confirmation: 'x' }));
  assert.equal(bad.code, 1);
  assert.match(bad.err, /dry run/);
  const ok = veyro('confirm', String(id), JSON.stringify({ status: 'DryRun', answers: { 'Notice period': '60' } }));
  assert.equal(ok.code, 0, ok.err);
  assert.equal(q('SELECT status FROM applications WHERE id = ?', id).status, 'DryRun');
  assert.equal(veyro('pending').json.length, 0);
});

test('the run cap refuses a second claim on the same board', () => {
  const [, second] = veyro('queue', '--connector', target.connector, '--limit', '5').json;
  if (!second) return;
  const r = veyro('claim', JSON.stringify({ run, company: second.company ?? 'y', role: second.title, connector: second.connector, url: second.url }));
  assert.equal(r.code, 3);
  assert.match(r.json.reasons.join(), /cap reached/);
  veyro('run', 'finish', String(run), 'ok', '{"dry_run": true}');
  assert.equal(q('SELECT status FROM runs WHERE id = ?', run).status, 'ok');
});

test('kill switch refuses claims until go', () => {
  const r2 = veyro('run', 'start', 'apply').json.run;
  veyro('stop', 'e2e');
  const [job] = veyro('queue', '--limit', '1').json;
  const refused = veyro('claim', JSON.stringify({ run: r2, company: job.company ?? 'z', role: job.title, connector: job.connector, url: job.url }));
  assert.equal(refused.code, 3);
  assert.match(refused.out, /kill switch/);
  veyro('go');
  assert.equal(q(`SELECT COUNT(*) n FROM settings WHERE key = 'kill'`).n, 0);
});

test('a lead goes from needs_you to a draft; sending without Gmail fails cleanly', () => {
  const id = veyro('record', 'outreach', JSON.stringify({ kind: 'email_application', target: 'hiring@example.com', body: 'post text', status: 'needs_you' })).json.id;
  const d = veyro('outreach', 'draft', String(id), JSON.stringify({ subject: 'Application', body: 'Hi', resume: 'data-ai' }));
  assert.equal(d.code, 0, d.err);
  assert.equal(veyro('outreach', 'list', '--status', 'drafted').json.some((o) => o.id === id), true);
  const send = veyro('email', 'send', String(id));
  assert.equal(send.code, 1);
  assert.match(send.err, /Gmail is not set up/);
  assert.equal(q('SELECT status FROM outreach WHERE id = ?', id).status, 'drafted');
});

test('resume pick and export produce a real PDF', () => {
  const pick = veyro('resume', 'pick', '--url', target.url);
  assert.equal(pick.code, 0, pick.err);
  assert.ok(['data-ai', 'backend'].includes(pick.json.slug));
  const out = veyro('resume', 'export', pick.json.slug).out.trim();
  assert.ok(existsSync(out));
  assert.equal(execFileSync('head', ['-c', '5', out]).toString(), '%PDF-');
});

test('find --offline re-reads caches and adds nothing', () => {
  veyro('find', '--offline', '--no-triage'); // takes in whatever the last scan left behind
  const before = q('SELECT COUNT(*) n FROM listings').n;
  const f = veyro('find', '--offline', '--no-triage');
  assert.equal(f.code, 0, f.err);
  assert.ok(f.json.agentOnly.includes('naukri'));
  assert.equal(q('SELECT COUNT(*) n FROM listings').n, before);
});

test('apps, doc and backup', () => {
  assert.ok(veyro('apps', '--limit', '3').json.length > 0);
  assert.ok(veyro('doc', 'list', '--kind', 'report').json.length > 0);
  const b = veyro('backup').out.trim();
  assert.ok(existsSync(b));
  assert.equal(q('SELECT COUNT(*) n FROM listings').n, new DatabaseSync(b, { readOnly: true }).prepare('SELECT COUNT(*) n FROM listings').get().n);
  rmSync(b);
});

test('bad input fails with a one-line error, not a stack trace', () => {
  const r = veyro('confirm', '999999999', '{"status":"Applied"}');
  assert.equal(r.code, 1);
  assert.match(r.err, /^veyro confirm: no application 999999999/);
  assert.doesNotMatch(r.err, /at .*\.mjs/);
});
