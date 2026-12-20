import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inBand, bandOf, payMaxInr, DEFAULT_BAND } from '../src/domain/screening/band.mjs';
import { parseYearsRange } from '../src/utils/listing.mjs';
import { judge, screenBand } from '../src/domain/screening/screen.mjs';
import { openDb } from '../src/db/index.mjs';
import { recordListings } from '../src/domain/applications/tracker.mjs';

test('postings whose range overlaps 2-3 years are in band', () => {
  for (const t of ['1+ years', '2+ years', '3+ years', '2-5 years', '1 to 3 Yrs', 'Any (new grads ok)', 'none stated']) {
    const { min, max } = parseYearsRange(t);
    assert.equal(inBand(min, max).ok, true, t);
  }
  for (const t of ['4+ years', '5+ years', '0-1 yrs', 'Fresher', '6-10 years']) {
    const { min, max } = parseYearsRange(t);
    assert.equal(inBand(min, max).ok, false, t);
  }
});

test('the band comes from me.yml and falls back to 2-3', () => {
  assert.deepEqual(bandOf({ targets: { experience_band: { min: 1, max: 4 } } }), { min: 1, max: 4 });
  assert.deepEqual(bandOf({}), DEFAULT_BAND);
  assert.deepEqual(bandOf({ targets: { experience_band: { min: 5, max: 2 } } }), DEFAULT_BAND);
});

test('the free screen drops out-of-band and fresher postings', () => {
  assert.match(judge({ title: 'Backend Engineer', min_years: 4 }).reason, /above your 2-3 yr band/);
  assert.match(judge({ title: 'Data Engineer', min_years: 0, max_years: 1 }).reason, /below your 2-3 yr band/);
  assert.equal(judge({ title: 'Graduate Trainee - Software' }).verdict, 'DROP');
  assert.equal(judge({ title: 'Backend Engineer', location: 'Pune', min_years: 3 }).verdict, 'KEEP');
});

test('screenBand parks out-of-band listings and brings them back when the band widens', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  const add = (url, status, min, max) => Number(db.prepare(`INSERT INTO listings (connector, url, status, min_years, max_years, first_seen_at, last_seen_at)
    VALUES ('ats', ?, ?, ?, ?, '2026-01-01', '2026-01-01')`).run(url, status, min, max).lastInsertRowid);
  const four = add('https://x.test/4', 'fit', 4, null);
  const three = add('https://x.test/3', 'fit', 3, null);
  const unknown = add('https://x.test/u', 'fit', null, null);
  db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, created_at) VALUES (?, 'triage', 'PASS', '2026-01-01')`).run(four);
  const pinned = add('https://x.test/p', 'fit', 2, null);
  db.prepare(`UPDATE listings SET location = 'Remote (United States, Eastern Europe, Vietnam)' WHERE id = ?`).run(pinned);
  const asia = add('https://x.test/a', 'fit', 2, null);
  db.prepare(`UPDATE listings SET location = 'San Francisco / Singapore / Remote (Asia) / Remote (North America)' WHERE id = ?`).run(asia);
  const indiaRemote = add('https://x.test/i', 'fit', 2, null);
  db.prepare(`UPDATE listings SET location = 'IN / Remote (IN)' WHERE id = ?`).run(indiaRemote);
  assert.deepEqual(screenBand(db, { min: 2, max: 3 }), { out: 1, back: 0, pinned_remote: 1 });
  assert.match(db.prepare('SELECT skip_reason FROM listings WHERE id = ?').get(pinned).skip_reason, /remote only outside India/);
  assert.equal(db.prepare('SELECT status FROM listings WHERE id = ?').get(indiaRemote).status, 'fit');
  assert.equal(db.prepare('SELECT status FROM listings WHERE id = ?').get(asia).status, 'fit', 'one remote option open to Asia keeps it');
  const st = (id) => db.prepare('SELECT status, skip_reason FROM listings WHERE id = ?').get(id);
  assert.equal(st(four).status, 'skip');
  assert.match(st(four).skip_reason, /^band: asks 4\+ yrs/);
  assert.equal(st(three).status, 'fit');
  assert.equal(st(unknown).status, 'fit');
  assert.deepEqual(screenBand(db, { min: 2, max: 4 }), { out: 0, back: 1, pinned_remote: 0 });
  assert.equal(st(four).status, 'fit', 'triage had passed it, so it returns to fit');
});

test('board passes record every job they see; out-of-band cards become skips', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  const r = recordListings(db, [
    { connector: 'naukri', url: 'https://n.test/1', company: 'A', title: 'Data Engineer', location: 'Noida', years: '2-5 Yrs', status: 'fit', reason: 'python + aws' },
    { connector: 'naukri', url: 'https://n.test/2', company: 'B', title: 'Backend Engineer', location: 'Pune', years: '5-8 Yrs', status: 'fit' },
    { connector: 'naukri', url: 'https://n.test/3', company: 'C', title: 'Java Developer', years: '2-4 Yrs', status: 'skip', reason: 'off-stack: Java-only' },
  ]);
  assert.deepEqual(r, { new: 3, updated: 0, fit: 1, skip: 2, band: 1 });
  const row = (u) => db.prepare('SELECT status, skip_reason, fit_reason, min_years, max_years, region FROM listings WHERE url = ?').get(u);
  assert.equal(row('https://n.test/1').status, 'fit');
  assert.equal(row('https://n.test/1').region, 'india');
  assert.match(row('https://n.test/2').skip_reason, /^band: asks 5\+ yrs/);
  assert.equal(row('https://n.test/3').skip_reason, 'off-stack: Java-only');
  assert.deepEqual(recordListings(db, [{ connector: 'naukri', url: 'https://n.test/1', years: '2-5 Yrs', status: 'fit' }]).updated, 1);
  assert.throws(() => recordListings(db, [{ url: 'x' }]), /url and connector/);
});

test('pay parsing: lakh, million, thousand, plain rupees', () => {
  assert.equal(payMaxInr('₹15L – ₹22L'), 2_200_000);
  assert.equal(payMaxInr('₹1M - ₹2.5M INR'), 2_500_000);
  assert.equal(payMaxInr('15-20 LPA'), 2_000_000);
  assert.equal(payMaxInr('800000-1200000 INR'), 1_200_000);
  assert.equal(payMaxInr('₹800K'), 800_000);
  assert.equal(payMaxInr('$120K - $150K'), null);
  assert.equal(payMaxInr(null), null);
});

test('strict_min: only postings whose minimum is exactly the band floor', () => {
  const band = bandOf({ targets: { experience_band: { min: 2, max: 2, strict_min: true } } });
  for (const t of ['2+ years', '2-4 years', '2-5 Yrs', 'none stated']) {
    const { min, max } = parseYearsRange(t);
    assert.equal(inBand(min, max, band).ok, true, t);
  }
  for (const t of ['1+ years', '1 to 3 Yrs', '3+ years', '3-5 years', '0-1 yrs']) {
    const { min, max } = parseYearsRange(t);
    assert.equal(inBand(min, max, band, '₹30L – ₹40L').ok, false, t);
  }
  assert.match(inBand(1, 3, band).reason, /minimum must be 2\+/);
});

test('below the band still counts when the pay beats the current CTC', () => {
  const band = bandOf({ targets: { experience_band: { min: 2, max: 3, below_ok_if_pays_above_current: true } }, compensation: { current_ctc_lpa: 7.5 } });
  assert.equal(band.belowOkAboveInr, 750_000);
  assert.ok(inBand(0, 1, band, '₹10L – ₹25L').ok);
  assert.ok(!inBand(0, 1, band, '₹4L – ₹6L').ok);
  assert.ok(!inBand(0, 1, band, null).ok, 'unknown pay stays out');
  assert.ok(!inBand(5, null, band, '₹40L – ₹60L').ok, 'above the band stays out whatever the pay');
  assert.ok(!inBand(0, 1, DEFAULT_BAND, '₹10L – ₹25L').ok, 'rule off by default');
  assert.equal(judge({ title: 'Graduate Trainee - Backend', salary_text: '₹10L – ₹25L', min_years: 0, max_years: 1 }, { band }).verdict, 'KEEP');
});
