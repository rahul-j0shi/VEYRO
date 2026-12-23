import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyTitle, targetingFrom, searchTerms, familiesOf } from '../src/domain/targeting/index.mjs';
import { judge, screenTitles } from '../src/domain/screening/screen.mjs';
import { openDb, upsertListing } from '../src/db/index.mjs';

const none = join(tmpdir(), 'no-targeting.yml');
const backendDataAi = targetingFrom({ targets: { roles: ['Data Engineer', 'AI Engineer', 'Backend Engineer'], adjacent: ['MLOps', 'Forward Deployed Engineer (heavy coding)'], experience_band: { min: 2, max: 3 } } }, none);
const frontendSenior = targetingFrom({ targets: { roles: ['Frontend Engineer', 'Mobile Developer'], experience_band: { min: 6, max: 10 } } }, none);

test('titles are kept or dropped by your own target roles, not a fixed list', () => {
  const v = (title, t) => classifyTitle(title, t).verdict;
  assert.equal(v('Backend Engineer', backendDataAi), 'KEEP');
  assert.equal(v('Machine Learning Engineer', backendDataAi), 'KEEP');
  assert.equal(v('Frontend Developer', backendDataAi), 'DROP');
  assert.equal(v('Software Engineer', backendDataAi), 'STRETCH');
  assert.equal(v('Forward Deployed Engineer', backendDataAi), 'KEEP'); // adjacent, as a phrase
  assert.equal(v('Customer Success Engineer', backendDataAi), 'DROP'); // its family isn't pulled in
  // someone else's profile flips the same titles
  assert.equal(v('Frontend Developer', frontendSenior), 'KEEP');
  assert.equal(v('iOS Engineer', frontendSenior), 'KEEP');
  assert.equal(v('Backend Engineer', frontendSenior), 'DROP');
});

test('seniority follows your experience band', () => {
  assert.equal(classifyTitle('Staff Frontend Engineer', frontendSenior).verdict, 'KEEP');
  assert.equal(classifyTitle('Staff Backend Engineer', backendDataAi).verdict, 'DROP');
  assert.equal(classifyTitle('Engineering Manager', backendDataAi).verdict, 'DROP');
  assert.equal(classifyTitle('Senior Data Engineer', backendDataAi).verdict, 'STRETCH');
  assert.equal(classifyTitle('Senior Frontend Engineer', frontendSenior).verdict, 'KEEP');
  assert.equal(classifyTitle('Member of Technical Staff', backendDataAi).verdict, 'STRETCH');
});

test('profile/targeting.yml adds families, keep words and drop words', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'veyro-')), 'targeting.yml');
  writeFileSync(file, 'families: [devops]\nkeep: ["data platform"]\ndrop: ["crypto"]\n');
  const t = targetingFrom({ targets: { roles: ['Backend Engineer'], experience_band: { min: 2, max: 3 } } }, file);
  assert.equal(classifyTitle('Site Reliability Engineer', t).verdict, 'KEEP');
  assert.equal(classifyTitle('Crypto Backend Engineer', t).verdict, 'DROP');
  assert.equal(classifyTitle('Data Platform Specialist', t).verdict, 'KEEP');
});

test('search terms come from your roles', () => {
  assert.deepEqual(searchTerms(backendDataAi), ['Data Engineer', 'AI Engineer', 'Backend Engineer', 'MLOps Engineer', 'Forward Deployed Engineer']);
  assert.deepEqual(familiesOf('ML / LLM Infrastructure Engineer').includes('ai'), true);
});

test('the screen uses the targeting it is given', () => {
  assert.equal(judge({ title: 'Frontend Developer', min_years: 7 }, { targeting: frontendSenior, band: { min: 6, max: 10 }, minimumInr: 0 }).verdict, 'KEEP');
  assert.equal(judge({ title: 'Frontend Developer' }).verdict, 'DROP'); // default targeting: backend, data, AI
});

test('stored jobs follow the title rules of today: old drops come back, unread misfits leave the queue', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  const add = (id, title, o = {}) => upsertListing(db, { connector: 'yc', url: `https://x.test/${id}`, title, status: 'seen', ...o }).id;
  const status = (id) => db.prepare('SELECT status FROM listings WHERE id = ?').get(id).status;
  const triage = (id, verdict) => db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, reason, created_at) VALUES (?, 'triage', ?, '', '2026-01-01')`).run(id, verdict);
  const mts = add(1, 'Member of Technical Staff (Backend)', { status: 'skip', skip_reason: 'prefilter: title: Staff' });
  const sales = add(2, 'Sales Manager', { status: 'skip', skip_reason: 'prefilter: title: Sales' });
  const other = add(3, 'Backend Engineer', { status: 'skip', skip_reason: 'needs a test' });
  const unread = add(4, 'Principal Backend Engineer', { status: 'fit', fit_reason: 'title match' });
  const read = add(5, 'Principal Backend Engineer', { status: 'fit', fit_reason: '2 years, remote', jd_text: 'We need a backend engineer.' });
  const passed = add(6, 'Principal Backend Engineer', { status: 'fit' });
  const failed = add(7, 'Principal Backend Engineer', { status: 'fit', fit_reason: 'back in the queue', jd_text: 'x' });
  triage(passed, 'PASS'); triage(failed, 'FAIL');
  assert.deepEqual(screenTitles(db), { out: 2, back: 1 });
  assert.deepEqual([mts, sales, other, unread, read, passed, failed].map(status), ['new', 'skip', 'skip', 'skip', 'fit', 'fit', 'skip']);
  assert.deepEqual(screenTitles(db), { out: 0, back: 0 });
});
