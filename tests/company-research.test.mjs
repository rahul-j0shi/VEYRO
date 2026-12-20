import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, upsertListing } from '../src/db/index.mjs';
import { setBudget } from '../src/domain/budgets/index.mjs';
import { researchCompanies, researchQueue } from '../src/pipelines/company-research.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));

test('companies behind live jobs are researched once, within the daily budget, from any board', async () => {
  const db = freshDb();
  const acme = upsertListing(db, { connector: 'naukri', url: 'https://www.naukri.com/1', apply_url: 'https://boards.greenhouse.io/acme/jobs/1', company_name: 'Acme', title: 'Backend Engineer', status: 'seen' }).id;
  db.prepare(`INSERT INTO listing_scores (listing_id, total, parts_json, scored_at) VALUES (?, 80, '{}', '2026-12-20')`).run(acme); // best job first
  upsertListing(db, { connector: 'hirist', url: 'https://www.hirist.com/2', company_name: 'Beta', title: 'Data Engineer', status: 'seen' });
  upsertListing(db, { connector: 'hirist', url: 'https://www.hirist.com/3', company_name: 'Gone', title: 'Data Engineer', status: 'skip' });
  setBudget(db, 'research.per-day', '1');
  const calls = [];
  const deps = {
    resolveWebsite: async (u) => { calls.push(['site', u]); return { website: 'https://acme.example' }; },
    about: async () => 'Acme builds data tools for logistics teams.',
    crawlCompany: async (_db, id) => { calls.push(['crawl', id]); return { found: ['jobs@acme.example (generic, website)'] }; },
  };
  const r1 = await researchCompanies(db, { deps });
  assert.equal(r1.researched, 1);
  assert.equal(r1.contacts, 1);
  assert.equal(calls[0][1], 'https://boards.greenhouse.io/acme/jobs/1');
  assert.match(db.prepare(`SELECT description FROM companies WHERE name = 'Acme'`).get().description, /logistics/);
  const r2 = await researchCompanies(db, { deps });
  assert.equal(r2.skipped, 'research.per-day reached');
  setBudget(db, 'research.per-day', '10');
  const r3 = await researchCompanies(db, { deps });
  assert.equal(r3.researched, 1, 'only Beta is left: Acme is fresh, Gone has no live job');
  assert.equal(researchQueue(db, { limit: 10, ttlDays: 30 }).length, 0);
});
