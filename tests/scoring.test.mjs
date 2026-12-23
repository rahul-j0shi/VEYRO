import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, upsertListing } from '../src/db/index.mjs';
import { scoreListing, scoreListings, skillTerms } from '../src/domain/scoring/index.mjs';
import { anyChanceRules, candidateBrief } from '../src/pipelines/triage.mjs';
import { DEFAULT_TARGETING } from '../src/domain/targeting/index.mjs';

const at = Date.parse('2026-12-20T00:00:00Z');
const me = { skills: { languages: ['Python', 'SQL', 'Go'], data: ['Airflow', 'Kafka'], databases: ['PostgreSQL'], years: { python: 3 } } };
const jd = 'We build data pipelines in Python with Airflow, Kafka and PostgreSQL. SQL every day. '.repeat(5);

test('a fresh, in-band backend job with your skills scores high, with reasons', () => {
  const s = scoreListing({ title: 'Data Engineer', min_years: 2, max_years: 4, jd_text: jd, posted_at: '2026-12-19T00:00:00Z' }, { skills: skillTerms(me), at });
  assert.ok(s.total >= 85, `got ${s.total}`);
  assert.match(s.reasons.join(' · '), /skills: python, sql, airflow, kafka, postgresql/);
  const weak = scoreListing({ title: 'Software Engineer', min_years: 6, jd_text: 'Java and Spring. '.repeat(30), posted_at: '2026-11-01T00:00:00Z' }, { skills: skillTerms(me), at });
  assert.ok(weak.total < 40, `got ${weak.total}`);
});

test('scores are stored, and redone once the JD arrives', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  const id = upsertListing(db, { connector: 'himalayas', url: 'https://x.example/1', company_name: 'Acme', title: 'Backend Engineer', status: 'seen' }).id;
  assert.equal(scoreListings(db, { me, at }).scored, 1);
  assert.equal(scoreListings(db, { me, at }).scored, 0);
  db.prepare('UPDATE listings SET jd_text = ? WHERE id = ?').run(jd, id);
  assert.equal(scoreListings(db, { me, at }).scored, 1);
  assert.ok(db.prepare('SELECT total FROM listing_scores WHERE listing_id = ?').get(id).total > 0);
  db.prepare(`UPDATE listing_scores SET scored_at = '2026-01-01T00:00:00.000Z'`).run();
  assert.equal(scoreListings(db, { me, at }).scored, 1, 'an older score is redone, since the posting has aged');
});

test('triage rules and the brief come from the profile', () => {
  const rules = anyChanceRules({ location: { country: 'Germany' } }, { ...DEFAULT_TARGETING, roles: ['Frontend Engineer'], bandMin: 6, bandMax: 9 });
  assert.match(rules, /a stated minimum of 10\+ years/);
  assert.match(rules, /other than Germany/);
  assert.match(rules, /Frontend Engineer/);
  const brief = candidateBrief({ targets: { roles: ['Backend Engineer'], experience_band: { min: 2, max: 3 } } }, mkdtempSync(join(tmpdir(), 'veyro-p-')));
  assert.match(brief, /Target roles: Backend Engineer/);
  assert.match(brief, /2-3 years/);
});
