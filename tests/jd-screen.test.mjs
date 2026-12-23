import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, upsertListing } from '../src/db/index.mjs';
import { yearsFromJd, refusalIn, screenJds, jdRules } from '../src/domain/screening/jd.mjs';
import { screenBand } from '../src/domain/screening/screen.mjs';
import { recordListings } from '../src/domain/applications/tracker.mjs';
import { rehomeListings } from '../src/domain/fetch/rehome.mjs';
import { ageToDate, yearsInText } from '../src/utils/listing.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const pad = (s) => `${s}\n${'We build a payments platform used by many teams. '.repeat(6)}`;
const band = { min: 2, max: 3 };
const row = (db, id) => db.prepare('SELECT status, skip_reason, min_years, max_years FROM listings WHERE id = ?').get(id);

test('a JD\'s stated years are read; a team size or an unclear mention is not', () => {
  assert.deepEqual(yearsFromJd(pad('Requirements:\n- 5+ years of professional software engineering experience')), { min: 5, max: null });
  assert.deepEqual(yearsFromJd(pad('We are a team of 40 people, founded 12 years ago.')), { min: null, max: null });
  assert.deepEqual(yearsFromJd('5+ years'), { min: null, max: null }, 'too short to be a JD');
});

test('a plain refusal closes a role abroad, and only there', () => {
  const abroad = { location: 'Austin, United States', authorizedIn: ['India'] };
  assert.match(refusalIn(pad('We are unable to provide visa sponsorship for this position.'), abroad), /sponsor/);
  assert.match(refusalIn(pad('Applicants must be a U.S. citizen or lawful permanent resident.'), abroad), /citizens/);
  assert.match(refusalIn(pad('Currently possesses and maintains an active U.S. Secret Clearance.'), abroad), /clearance/);
  assert.equal(refusalIn(pad('We are unable to provide visa sponsorship.'), { ...abroad, location: 'Remote' }), null, 'remote with no country pinned');
  assert.equal(refusalIn(pad('We are unable to provide visa sponsorship.'), { ...abroad, location: 'Pune, India' }), null);
  assert.equal(refusalIn(pad('We are unable to provide visa sponsorship.'), { location: 'London, United Kingdom', authorizedIn: ['United Kingdom'] }), null);
});

test('questions on the form and softer wording are not refusals', () => {
  const at = { location: 'New York, United States', authorizedIn: ['India'] };
  for (const s of [
    'Do you presently hold an active U.S. security clearance?',
    'Are you authorized to work in the United States without employer sponsorship?',
    'You hold an active US security clearance or are eligible to obtain one.',
    'We are not sponsoring new H-1B petitions this quarter, transfers are welcome.',
    '[If applicable, otherwise delete] We cannot provide visa sponsorship for this role.',
  ]) assert.equal(refusalIn(pad(s), at), null, s);
});

test('the JD screen fills years, skips what is ruled out, and a wider band brings it back', () => {
  const db = freshDb();
  const add = (n, l) => upsertListing(db, { connector: 'ats', url: `https://x.test/${n}`, title: 'Backend Engineer', location: 'Pune, India', status: 'fit', ...l }).id;
  const five = add(1, { jd_text: pad('Requirements:\n- 5+ years of professional software engineering experience') });
  const two = add(2, { jd_text: pad('Requirements:\n- 2+ years of professional software engineering experience') });
  const said = add(3, { min_years: 2, jd_text: pad('Requirements:\n- 8+ years of professional software engineering experience') });
  const us = add(4, { location: 'Boston, United States', jd_text: pad('US citizenship required.') });
  assert.deepEqual(screenJds(db, jdRules({ work_authorization: { authorized_in: ['India'] } }, band)), { read: 4, band: 1, closed: 1 });
  assert.match(row(db, five).skip_reason, /^band: asks 5\+ yrs/);
  assert.deepEqual({ ...row(db, two) }, { status: 'fit', skip_reason: null, min_years: 2, max_years: null });
  assert.equal(row(db, said).status, 'fit', "the posting's own years win over the JD's");
  assert.match(row(db, us).skip_reason, /^closed: citizens only/);
  assert.equal(screenBand(db, { min: 2, max: 5 }).back, 1);
  assert.equal(row(db, five).status, 'seen');
});

test('a job recorded from a board with its JD is screened on the way in', async () => {
  const db = freshDb();
  const { screenJd } = await import('../src/domain/screening/jd.mjs');
  const r = recordListings(db, [
    { connector: 'uplers', url: 'https://u.test/1', title: 'Data Engineer', location: 'India', status: 'fit', jd_text: pad('Requirements:\n- 6+ years of professional data engineering experience') },
    { connector: 'uplers', url: 'https://u.test/2', title: 'Data Engineer', location: 'India', status: 'fit', jd_text: pad('Python and SQL.') },
  ], band, null, { screenJd: (l) => screenJd(db, l, jdRules({}, band)) });
  assert.deepEqual(r, { new: 2, updated: 0, fit: 1, skip: 1, band: 1 });
});

test('listings of a source that no longer exists move to the connector their URL belongs to', () => {
  const db = freshDb();
  for (const [c, u] of [['oldsource', 'https://jobs.ashbyhq.com/a/1'], ['hn', 'https://news.ycombinator.com/item?id=1'], ['yc', 'https://www.ycombinator.com/x'], ['manual', 'https://y.test/1']]) upsertListing(db, { connector: c, url: u, title: 'X' });
  const route = (u) => (/ycombinator/.test(u) ? 'hn-hiring' : 'ats');
  assert.equal(rehomeListings(db, { known: ['ats', 'yc', 'hn-hiring'], route }), 2);
  assert.deepEqual(db.prepare('SELECT connector FROM listings ORDER BY id').all().map((r) => r.connector), ['ats', 'hn-hiring', 'yc', 'manual']);
  assert.equal(rehomeListings(db, { known: ['ats', 'yc', 'hn-hiring'], route }), 0);
});

test('posting ages in every form boards use', () => {
  const ref = new Date('2026-12-23T12:00:00Z');
  const cases = { '30+ days ago': '2026-11-23', Today: '2026-12-23', 'Just now': '2026-12-23', 'few hours ago': '2026-12-23', Yesterday: '2026-12-22', '3d': '2026-12-20', '2w ago': '2026-12-09', 'Posted 3 days ago': '2026-12-20', '1mo': '2026-11-23', 'an hour ago': '2026-12-23' };
  for (const [t, d] of Object.entries(cases)) assert.equal(ageToDate(t, ref), d, t);
  for (const t of [null, '', 'Pune', '3 openings']) assert.equal(ageToDate(t, ref), null, String(t));
});

test('years in free text need the word years', () => {
  assert.deepEqual(yearsInText('Backend Engineer 2, team of 40'), { min: null, max: null });
  assert.deepEqual(yearsInText('2-5 yrs'), { min: 2, max: 5 });
  assert.deepEqual(yearsInText('Python, 3+ years'), { min: 3, max: null });
});
