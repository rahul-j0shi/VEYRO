import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { check, similarTitle, recordApplication, recordOutreach, queue } from '../src/domain/applications/tracker.mjs';
import { experience } from '../src/domain/profile/index.mjs';
import { regionOf, parseMinYears } from '../src/utils/listing.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));

test('similar titles', () => {
  assert.ok(similarTitle('Senior Backend Engineer', 'Backend Engineer II'));
  assert.ok(similarTitle('AI Engineer, Agents', 'AI Engineer'));
  assert.ok(!similarTitle('Data Engineer', 'Frontend Developer'));
  assert.ok(!similarTitle('', 'Backend Engineer'));
});

test('cooldown: same company + similar title within 30 days', () => {
  const db = freshDb();
  recordApplication(db, { company: 'Acme Inc', role: 'Backend Engineer', status: 'Applied', channel: 'manual', url: 'https://x.test/1' });
  const r = check(db, { company: 'ACME', title: 'Senior Backend Engineer' });
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /within 30 days/);
  assert.ok(check(db, { company: 'Acme', title: 'Data Analyst' }).ok);
});

test('cooldown: max 2 per company per 14 days', () => {
  const db = freshDb();
  recordApplication(db, { company: 'Acme', role: 'Backend Engineer', status: 'Applied', channel: 'manual' });
  recordApplication(db, { company: 'Acme', role: 'Data Engineer', status: 'Applied', channel: 'manual' });
  const r = check(db, { company: 'Acme', title: 'AI Engineer' });
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /max 2/);
});

test('cooldown: old applications do not block', () => {
  const db = freshDb();
  recordApplication(db, { company: 'Acme', role: 'Backend Engineer', status: 'Applied', channel: 'manual', applied_at: '2026-01-01T00:00:00.000Z' });
  assert.ok(check(db, { company: 'Acme', title: 'Backend Engineer' }, Date.parse('2026-03-01')).ok);
});

test('skipped applications do not count toward cooldowns', () => {
  const db = freshDb();
  recordApplication(db, { company: 'Acme', role: 'Backend Engineer', status: 'SKIP', url: 'https://x.test/2' });
  assert.ok(check(db, { company: 'Acme', title: 'Backend Engineer', url: 'https://x.test/2' }).ok);
});

test('no repeat contact within 30 days', () => {
  const db = freshDb();
  recordOutreach(db, { kind: 'email_application', target: 'hr@acme.test', body: 'hi', status: 'drafted' });
  assert.equal(check(db, { company: 'Acme', title: 'X', email: 'HR@acme.test' }).ok, false);
});

test('evaluated-but-not-applied listings stay in the queue', () => {
  const db = freshDb();
  db.prepare(`INSERT INTO listings (connector, url, title, status, fit_score, first_seen_at, last_seen_at) VALUES ('yc','https://x.test/e','AI','fit',4.5,'2026-01-01','2026-01-01')`).run();
  recordApplication(db, { company: 'E', role: 'AI', status: 'Evaluated', url: 'https://x.test/e' });
  assert.equal(queue(db).length, 1);
});

test('applied listings leave the queue', () => {
  const db = freshDb();
  db.prepare(`INSERT INTO listings (connector, url, title, status, fit_score, first_seen_at, last_seen_at) VALUES ('yc','https://x.test/q','Backend','fit',4.5,'2026-01-01','2026-01-01')`).run();
  assert.equal(queue(db).length, 1);
  recordApplication(db, { company: 'Q', role: 'Backend', status: 'Applied', channel: 'manual', url: 'https://x.test/q' });
  assert.equal(queue(db).length, 0);
});

test('experience in every format', () => {
  const me = { experience: { full_time_start: '2024-08-01' } };
  assert.deepEqual(experience(me, new Date('2026-12-12')), { months: 28, integer: 2, decimal: 2.3, text: '2 years 4 months' });
  assert.equal(experience(me, new Date('2025-08-01')).text, '1 year');
});

test('region and min years', () => {
  assert.equal(regionOf('Bengaluru, KA, IN'), 'india');
  assert.equal(regionOf('Remote (IN)'), 'india');
  assert.equal(regionOf('Remote in US'), 'abroad');
  assert.equal(regionOf('Remote (Canada)'), 'abroad');
  assert.equal(regionOf('Remote'), 'remote');
  assert.equal(regionOf('London, United Kingdom'), 'abroad');
  assert.equal(parseMinYears('3+ years'), 3);
  assert.equal(parseMinYears('Any (new grads ok)'), 0);
  assert.equal(parseMinYears(null), null);
});

test('a failed submit stays in the queue for a retry', () => {
  const db = freshDb();
  db.prepare(`INSERT INTO listings (connector, url, title, status, fit_score, first_seen_at, last_seen_at) VALUES ('yc','https://x.test/f','Backend','fit',4.5,'2026-01-01','2026-01-01')`).run();
  const lid = db.prepare(`SELECT id FROM listings WHERE url = 'https://x.test/f'`).get().id;
  db.prepare(`INSERT INTO applications (listing_id, company_name, role, status, created_at, updated_at) VALUES (?, 'F', 'Backend', 'Failed', '2026-01-02', '2026-01-02')`).run(lid);
  assert.equal(queue(db).length, 1);
});

test('a Work at a Startup link resolves to the YC job already on file', async () => {
  const { canonicalUrl, recordListings } = await import('../src/domain/applications/tracker.mjs');
  const db = freshDb();
  db.prepare(`INSERT INTO listings (connector, url, external_id, title, status, first_seen_at, last_seen_at)
    VALUES ('yc', 'https://www.ycombinator.com/companies/acme/jobs/abc-backend', '555', 'Backend', 'fit', '2026-12-01', '2026-12-01')`).run();
  assert.equal(canonicalUrl(db, 'https://www.workatastartup.com/jobs/555'), 'https://www.ycombinator.com/companies/acme/jobs/abc-backend');
  assert.equal(canonicalUrl(db, 'https://www.workatastartup.com/jobs/999'), 'https://www.workatastartup.com/jobs/999');
  recordListings(db, [{ connector: 'yc', url: 'https://www.workatastartup.com/jobs/555', title: 'Backend', status: 'fit' }]);
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM listings`).get().n, 1);
});
