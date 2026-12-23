import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, upsertListing } from '../src/db/index.mjs';
import { cardScript, cardUrl, cardDate } from '../src/connectors/cards.mjs';
import { parseCards, readCardText, screenCards } from '../src/domain/screening/cards.mjs';
import { screenBand } from '../src/domain/screening/screen.mjs';
import { recordApplication } from '../src/domain/applications/tracker.mjs';
import { DEFAULT_TARGETING } from '../src/domain/targeting/index.mjs';
import { defineDescriptor } from '../src/connectors/define.mjs';
import uplers from '../connectors/uplers/descriptor.mjs';
import naukri from '../connectors/naukri/descriptor.mjs';
import { connectorStates } from '../src/connectors/registry.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const judgeWith = { band: { min: 2, max: 3 }, targeting: DEFAULT_TARGETING, minimumInr: 1_000_000 };
const take = (db, text, o = {}) => screenCards(db, { connector: 'uplers', cards: parseCards(text), urlOf: (r) => cardUrl(uplers.cards, r, uplers.site.home), dateOf: (r) => cardDate(uplers.cards, r), judgeWith, ...o });

test('every card script is valid JavaScript that carries its selectors', async () => {
  let n = 0;
  for (const { connector: c } of await connectorStates()) {
    const script = cardScript(c.descriptor.cards);
    if (!script) continue;
    n++;
    assert.doesNotThrow(() => new Function(`return ${script}`), c.id);
    assert.ok(script.includes(JSON.stringify(c.descriptor.cards.item)), c.id);
  }
  assert.ok(n >= 5);
  assert.equal(cardScript(null), null);
  assert.throws(() => defineDescriptor({ id: 'x', label: 'x', flows: { find: 'code' }, cards: { title: 'h3' } }), /needs an item selector/);
  assert.throws(() => defineDescriptor({ id: 'x', label: 'x', flows: { find: 'code' }, cards: { item: 'a', titel: 'h3' } }), /doesn't know titel/);
});

test('a reference becomes the job address and, where the board encodes it, the posting date', () => {
  assert.equal(cardUrl(uplers.cards, 'HR091226143513'), 'https://platform.uplers.com/talent/all-opportunities?activeJob=HR091226143513');
  assert.equal(cardUrl(naukri.cards, '/job-listings-data-engineer-1', naukri.site.home), 'https://www.naukri.com/job-listings-data-engineer-1');
  assert.equal(cardUrl(null, 'https://board.test/j?id=1'), 'https://board.test/j?id=1');
  assert.throws(() => cardUrl(naukri.cards, 'javascript alert(1)', naukri.site.home), /not a job reference/);
  assert.equal(cardDate(uplers.cards, 'HR091226143513'), '2026-12-09');
  assert.equal(cardDate(uplers.cards, 'HR1179508818418015'), null);
  assert.equal(cardDate(naukri.cards, '/x'), null);
});

test('card text gives years, pay, place and age', () => {
  assert.deepEqual(readCardText('3 - 6 Years Exp · Hybrid - Bengaluru · INR 30-40 Lacs per annum'), { min_years: 3, max_years: 6, salary: 'INR 30-40 Lacs per annum', posted: null, location: 'Hybrid - Bengaluru' });
  const w = readCardText('Full-time · ₹12L – ₹18L · In office • Pune · 2 years of exp · 3 days ago');
  assert.deepEqual([w.min_years, w.salary, w.location, Boolean(w.posted)], [2, '₹12L – ₹18L', 'In office • Pune', true]);
  assert.deepEqual(readCardText(''), { min_years: null, max_years: null, salary: null, posted: null, location: null });
  assert.throws(() => parseCards('just a title'), /line 1: expected/);
});

test('a page of cards is judged by code; only what is worth opening comes back, newest first', () => {
  const db = freshDb();
  const r = take(db, `
    HR101226143513 | Backend Engineer | Acme | 2 - 4 Years Exp · Remote
    HR201226143513 | Data Engineer | Beta | 2 - 5 Years Exp · Onsite - Pune
    HR151226143513 | Data Engineer | Gamma | 6 - 9 Years Exp · Remote
    HR151226143514 | Podcast Director | Delta | 2 - 4 Years Exp · Remote
    HR151226143515 | AI Engineer | Eps | 2 - 4 Years Exp · INR 4-6 Lacs per annum · Remote`);
  assert.equal(r.read, 5);
  assert.equal(r.new, 5);
  assert.deepEqual(r.open.map((o) => o.company), ['Beta', 'Acme']);
  assert.deepEqual(r.skipped, { years: 1, title: 1, pay: 1 });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM listings').get().n, 5, 'every card is stored');
});

test('jobs already applied to, skipped, or in a cooldown are not opened again', () => {
  const db = freshDb();
  const page = 'HR101226143513 | Backend Engineer | Acme | Remote\nHR101226143514 | Data Engineer | Beta | Remote\nHR101226143515 | Backend Engineer | Gamma | Remote';
  take(db, page);
  const url = (r) => cardUrl(uplers.cards, r);
  recordApplication(db, { company: 'Acme', role: 'Backend Engineer', status: 'Applied', channel: 'manual', url: url('HR101226143513') });
  db.prepare(`UPDATE listings SET status = 'skip', skip_reason = 'needs a test' WHERE url = ?`).run(url('HR101226143514'));
  recordApplication(db, { company: 'Gamma', role: 'Backend Engineer', status: 'Applied', channel: 'manual' });
  const r = take(db, page);
  assert.deepEqual(r.open, []);
  assert.deepEqual(r.skipped, { 'already applied': 1, 'skipped before': 1, 'applied here recently': 1 });
  assert.equal(r.new, 0);
});

test('cards parked for their years come back when the band widens', () => {
  const db = freshDb();
  take(db, 'HR101226143513 | Backend Engineer | Acme | 4 - 6 Years Exp · Remote');
  assert.equal(screenBand(db, { min: 2, max: 3 }).back, 0);
  assert.equal(screenBand(db, { min: 2, max: 4 }).back, 1);
});

test('a fit already in the queue says so', () => {
  const db = freshDb();
  upsertListing(db, { connector: 'uplers', url: cardUrl(uplers.cards, 'HR101226143513'), title: 'Backend Engineer', company_name: 'Acme', status: 'fit' });
  assert.equal(take(db, 'HR101226143513 | Backend Engineer | Acme | Remote').open[0].note, 'already judged a fit');
});
