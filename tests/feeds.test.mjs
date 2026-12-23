import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { fetchFeed, toListing } from '../src/libs/platform-feeds/index.mjs';
import { getCursor, setCursor } from '../src/domain/fetch/cursors.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const day = (n) => Date.parse('2026-12-20T00:00:00Z') - n * 86_400_000;
const job = (i, age, extra = {}) => ({ title: "Backend Engineer", url: `https://feed.example/jobs/${i}`, company: `Acme ${i}`, location: 'Remote', postedAt: day(age), description: 'We need 2+ years of Python and PostgreSQL. '.repeat(10), ...extra });

test('an engine job becomes a listing with region and the JD, and years only when they are stated as years', () => {
  const l = toListing('himalayas', job(1, 0, { salary: { min: 100000, max: 150000, currency: 'USD', period: 'year' } }));
  assert.equal(l.connector, 'himalayas');
  assert.equal(l.min_years, null, "a full JD's years are left to the JD screen");
  assert.equal(toListing('himalayas', job(1, 0, { description: 'Python, 2+ years' })).min_years, 2);
  assert.equal(toListing('himalayas', job(1, 0, { description: 'Join our team of 40' })).min_years, null);
  assert.equal(l.region, 'remote');
  assert.equal(l.posted_at, '2026-12-20T00:00:00.000Z');
  assert.match(l.salary_text, /100,000-150,000 USD\/year/);
  assert.ok(l.jd_text.length > 200);
});

test('a feed stores what is new and the next fetch reads only what came after', async () => {
  const db = freshDb();
  const cursor = { get: () => getCursor(db, 'himalayas'), set: (v) => setCursor(db, 'himalayas', '', v) };
  const first = await fetchFeed({ db, runId: null, connector: 'himalayas', providerId: 'himalayas', cursor, fetchJobs: async () => [job(1, 3), job(2, 1)] });
  assert.deepEqual(first, { read: 2, newListings: 2, seenBefore: 0 });
  assert.equal(getCursor(db, 'himalayas').lastPostedAt, new Date(day(1)).toISOString());
  const second = await fetchFeed({ db, runId: null, connector: 'himalayas', providerId: 'himalayas', cursor, fetchJobs: async () => [job(1, 3), job(2, 1), job(3, 0)] });
  assert.deepEqual(second, { read: 3, newListings: 1, seenBefore: 0 });
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM listings WHERE connector = 'himalayas'`).get().n, 3);
});

test('the same job on two boards is one job, and the company ATS link becomes the apply link', async () => {
  const { upsertListing } = await import('../src/db/index.mjs');
  const { dedupeListings, normTitle } = await import('../src/domain/fetch/dedupe.mjs');
  const db = freshDb();
  const a = upsertListing(db, { connector: 'naukri', url: 'https://www.naukri.com/job/1', company_name: 'Acme Pvt Ltd', title: 'Backend Engineer - Bengaluru' }).id;
  const b = upsertListing(db, { connector: 'ats:greenhouse', url: 'https://boards.greenhouse.io/acme/jobs/9', company_name: 'Acme', title: 'Backend Engineer' }).id;
  const c = upsertListing(db, { connector: 'himalayas', url: 'https://himalayas.app/x', company_name: 'Other Co', title: 'Backend Engineer' }).id;
  const r = dedupeListings(db);
  assert.deepEqual(r, { fingerprinted: 3, duplicates: 1, atsLinks: 1 });
  const row = (id) => db.prepare('SELECT status, skip_reason, apply_url FROM listings WHERE id = ?').get(id);
  assert.equal(row(b).status, 'skip');
  assert.match(row(b).skip_reason, new RegExp(`duplicate of #${a} on naukri`));
  assert.equal(row(a).apply_url, 'https://boards.greenhouse.io/acme/jobs/9');
  assert.equal(row(c).status, 'new');
  assert.equal(normTitle('Sr. Data Engineer (Remote) | Pune'), 'senior data engineer');
});

test('company ATS boards found from listings join the scan, without touching your portals.yml', async () => {
  const { upsertListing } = await import('../src/db/index.mjs');
  const { atsBoardOf, discoverAtsBoards, mergedPortals } = await import('../src/domain/fetch/ats-discovery.mjs');
  const { readFileSync, writeFileSync } = await import('node:fs');
  const { load } = await import('js-yaml');
  assert.deepEqual(atsBoardOf('https://boards.greenhouse.io/acme/jobs/123'), { provider: 'greenhouse', board: 'https://job-boards.greenhouse.io/acme' });
  assert.deepEqual(atsBoardOf('https://jobs.lever.co/beta-co/abc'), { provider: 'lever', board: 'https://jobs.lever.co/beta-co' });
  assert.equal(atsBoardOf('https://www.naukri.com/job/1'), null);
  const db = freshDb();
  upsertListing(db, { connector: 'himalayas', url: 'https://himalayas.app/1', apply_url: 'https://jobs.ashbyhq.com/gamma/xyz', company_name: 'Gamma', title: 'Backend Engineer' });
  upsertListing(db, { connector: 'naukri', url: 'https://boards.greenhouse.io/acme/jobs/9', company_name: 'Acme', title: 'Data Engineer' });
  assert.deepEqual(discoverAtsBoards(db), { found: 2 });
  const dir = mkdtempSync(join(tmpdir(), 'veyro-'));
  const mine = join(dir, 'portals.yml');
  writeFileSync(mine, 'tracked_companies:\n  - name: Acme\n    careers_url: https://job-boards.greenhouse.io/acme\n');
  const r = mergedPortals(db, { mine, out: join(dir, 'merged.yml') });
  assert.deepEqual([r.mine, r.added], [1, 1]);
  const merged = load(readFileSync(r.path, 'utf8'));
  assert.deepEqual(merged.tracked_companies.map((t) => t.name), ['Acme', 'Gamma']);
  assert.equal(readFileSync(mine, 'utf8').includes('Gamma'), false);
});

test('an offline fetch reads nothing and leaves the cursor alone', async () => {
  const db = freshDb();
  const cursor = { get: () => getCursor(db, 'himalayas'), set: () => assert.fail('cursor moved') };
  const r = await fetchFeed({ db, runId: null, connector: 'himalayas', providerId: 'himalayas', cursor, offline: true, fetchJobs: async () => assert.fail('fetched') });
  assert.deepEqual(r, { read: 0, newListings: 0, seenBefore: 0 });
});

test('looking for an earlier copy of a job uses the fingerprint index, not a scan of every job', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT id FROM listings WHERE fingerprint = ? AND id != ? AND id < ? ORDER BY id LIMIT 1').all('a|b', 1, 1);
  assert.match(plan.map((p) => p.detail).join(' '), /listings_fingerprint/);
});
