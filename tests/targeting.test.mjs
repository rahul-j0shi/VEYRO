import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyTitle, targetingFrom, searchTerms, familiesOf } from '../src/domain/targeting/index.mjs';
import { judge } from '../src/domain/screening/screen.mjs';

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
