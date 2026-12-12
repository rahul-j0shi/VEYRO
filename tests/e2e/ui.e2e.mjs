// End-to-end check of the web UI against the real data/veyro.db.
// Every number the UI shows is compared with the same query run on the DB.
// Read-only, except the kill-switch round trip, which restores the original state.
//
//   npm run test:e2e                         (starts the UI on :4317 if it isn't running)
//   VEYRO_UI_URL=http://localhost:5000 npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { REPO_ROOT } from '../../core/paths.mjs';
import { DEFAULT_DB_PATH } from '../../core/db.mjs';

const BASE = process.env.VEYRO_UI_URL ?? 'http://localhost:4317';
const PAGE = 50;
const db = new DatabaseSync(DEFAULT_DB_PATH, { readOnly: true });
const n = (sql, ...a) => Number(db.prepare(sql).get(...a).n);
const fmt = (x) => x.toLocaleString('en-US');
const QUEUE_WHERE = `l.status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent'))`;

let browser;
let page;
let server;

async function up() {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}

before(async () => {
  if (!(await up())) {
    server = spawn('npm', ['--prefix', 'ui', 'start'], { cwd: REPO_ROOT, stdio: 'ignore', detached: true });
    for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
    assert.ok(await up(), `UI did not start at ${BASE}: run "npm --prefix ui run build" first`);
  }
  browser = await chromium.launch();
  page = await browser.newPage();
});

after(async () => {
  await browser?.close();
  if (server) process.kill(-server.pid);
  db.close();
});

const range = async () => (await page.getByTestId('range').textContent()).trim();
const rows = () => page.locator('tbody tr');
const go = async (path) => {
  const res = await page.goto(BASE + path);
  assert.equal(res.status(), 200, `${path} -> ${res.status()}`);
};

test('dashboard numbers match the DB', async () => {
  await go('/');
  const card = (label) => page.locator('a', { hasText: label }).locator('.text-2xl');
  assert.equal(await card('Ready to apply').textContent(), String(n(`SELECT COUNT(*) n FROM listings l WHERE ${QUEUE_WHERE}`)));
  assert.equal(await card('Listings seen').textContent(), fmt(n('SELECT COUNT(*) n FROM listings')));
  assert.equal(await card('Companies').textContent(), fmt(n('SELECT COUNT(*) n FROM companies')));
});

test('listings: pagination walks forward, back, and clamps', async () => {
  const total = n('SELECT COUNT(*) n FROM listings');
  await go('/listings');
  assert.equal(await range(), `1–${PAGE} of ${fmt(total)}`);
  assert.equal(await rows().count(), PAGE);
  const first1 = await rows().first().textContent();

  await page.getByRole('link', { name: 'Next' }).click();
  await page.waitForURL(/page=2/);
  assert.equal(await range(), `51–100 of ${fmt(total)}`);
  assert.notEqual(await rows().first().textContent(), first1);

  await page.getByRole('link', { name: 'Prev' }).click();
  await page.waitForURL((u) => !u.search.includes('page='));
  assert.equal(await rows().first().textContent(), first1);

  const last = Math.ceil(total / PAGE);
  await go('/listings?page=999999');
  assert.equal(await range(), `${fmt((last - 1) * PAGE + 1)}–${fmt(total)} of ${fmt(total)}`);
  assert.equal(await page.getByRole('link', { name: 'Next' }).getAttribute('aria-disabled'), 'true');
  await go('/listings?page=abc');
  assert.match(await range(), /^1–/);
});

test('listings: filters narrow the rows and survive paging', async () => {
  const expected = n(`SELECT COUNT(*) n FROM listings WHERE (title LIKE ? OR company_name LIKE ?) AND status = 'skip' AND region = 'india'`, '%engineer%', '%engineer%');
  assert.ok(expected > PAGE, 'needs more than one page of skipped India engineer listings');
  await go('/listings');
  await page.getByLabel('q').fill('engineer');
  await page.getByLabel('status').selectOption('skip');
  await page.getByLabel('region').selectOption('india');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/region=india/);
  assert.equal(await range(), `1–${PAGE} of ${fmt(expected)}`);
  for (const r of await rows().all()) {
    const t = await r.textContent();
    assert.ok(t.includes('skip') && t.includes('india'), `row outside the filter: ${t.slice(0, 80)}`);
  }
  await page.getByRole('link', { name: 'Next' }).click();
  await page.waitForURL(/page=2/);
  const url = new URL(page.url());
  assert.equal(url.searchParams.get('q'), 'engineer');
  assert.equal(url.searchParams.get('status'), 'skip');
  assert.equal(url.searchParams.get('region'), 'india');
  assert.equal(await page.getByLabel('region').inputValue(), 'india');
  assert.equal(await range(), `51–${Math.min(100, expected)} of ${fmt(expected)}`);
});

test('listings: a filter with no match shows the empty state, no pager', async () => {
  await go('/listings?q=zzzz-no-such-role-zzzz');
  await page.getByText('No listings match.').waitFor();
  assert.equal(await page.getByTestId('range').count(), 0);
});

test('queue: total and region filter match the DB', async () => {
  await go('/queue');
  assert.match(await range(), new RegExp(` of ${fmt(n(`SELECT COUNT(*) n FROM listings l WHERE ${QUEUE_WHERE}`))}$`));
  await page.getByLabel('region').selectOption('india');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/region=india/);
  const india = n(`SELECT COUNT(*) n FROM listings l WHERE ${QUEUE_WHERE} AND l.region = 'india'`);
  assert.match(await range(), new RegExp(` of ${fmt(india)}$`));
  assert.equal(await rows().count(), Math.min(PAGE, india));
});

test('companies: filters, search and the detail page', async () => {
  await go('/companies?fit=yes');
  const fit = n(`SELECT COUNT(*) n FROM companies c WHERE EXISTS (SELECT 1 FROM listings l WHERE l.company_id = c.id AND l.status = 'fit')`);
  assert.match(await range(), new RegExp(` of ${fmt(fit)}$`));

  const hiringYc = n(`SELECT COUNT(*) n FROM companies WHERE source = 'yc' AND hiring = 1`);
  await go('/companies');
  await page.getByLabel('source').selectOption('yc');
  await page.getByLabel('hiring').selectOption('yes');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/hiring=yes/);
  assert.match(await range(), new RegExp(` of ${fmt(hiringYc)}$`));

  const top = db.prepare(`SELECT id, name FROM companies WHERE source = 'yc' AND hiring = 1 AND length(name) > 3 ORDER BY id LIMIT 1`).get();
  await go(`/companies?q=${encodeURIComponent(top.name)}`);
  await page.getByRole('link', { name: top.name, exact: true }).first().click();
  await page.waitForURL(/\/companies\/\d+$/);
  assert.equal(await page.locator('h1').textContent(), top.name);
});

test('applications: status filter, search, detail and 404', async () => {
  await go('/applications');
  assert.match(await range(), new RegExp(` of ${n('SELECT COUNT(*) n FROM applications')}$`));

  const discarded = n(`SELECT COUNT(*) n FROM applications WHERE status = 'Discarded'`);
  await page.getByLabel('status').selectOption('Discarded');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/status=Discarded/);
  assert.equal(await rows().count(), discarded);

  const app = db.prepare(`SELECT id, company_name AS c FROM applications ORDER BY id DESC LIMIT 1`).get();
  await go(`/applications?q=${encodeURIComponent(app.c)}`);
  await page.getByRole('link', { name: app.c }).first().click();
  await page.waitForURL(new RegExp(`/applications/${app.id}$`));
  await page.getByText('History').waitFor();
  assert.equal(n('SELECT COUNT(*) n FROM application_events WHERE application_id = ?', app.id) > 0, true);

  const missing = await page.goto(`${BASE}/applications/99999999`);
  assert.equal(missing.status(), 404);
});

test('outreach page renders its state', async () => {
  await go('/outreach');
  const total = n('SELECT COUNT(*) n FROM outreach');
  if (total === 0) await page.getByText('No outreach yet.').waitFor();
  else assert.match(await range(), new RegExp(` of ${fmt(total)}$`));
});

test('resumes: previews and PDFs come from the DB', async () => {
  const variants = db.prepare('SELECT slug, content_html FROM resume_variants').all();
  assert.ok(variants.length >= 1, 'no resume variants built');
  for (const v of variants) {
    const pdf = await fetch(`${BASE}/api/resume/${v.slug}?download=1`);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.match(pdf.headers.get('content-disposition'), /^attachment/);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    const html = await (await fetch(`${BASE}/api/resume/${v.slug}?html`)).text();
    assert.equal(html, v.content_html);
  }
  assert.equal((await fetch(`${BASE}/api/resume/no-such-variant`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/doc/99999999`)).status, 404);
});

test('kill switch: stop and resume through the CLI, state restored', async () => {
  const veyro = (...a) => execFileSync(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...a], { cwd: REPO_ROOT });
  const kill = () => new DatabaseSync(DEFAULT_DB_PATH, { readOnly: true }).prepare(`SELECT value FROM settings WHERE key = 'kill'`).get()?.value ?? null;
  const original = kill();
  try {
    if (original) veyro('go');
    await go('/');
    await page.getByLabel('reason').fill('e2e test');
    await page.getByRole('button', { name: 'Stop everything' }).click();
    await page.getByText('Stopped.').waitFor();
    assert.equal(kill(), 'e2e test');
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.getByRole('button', { name: 'Stop everything' }).waitFor();
    assert.equal(kill(), null);
  } finally {
    if (original) veyro('stop', original);
    else if (kill()) veyro('go');
  }
});

test('no page logs a console error', async () => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
  for (const p of ['/', '/queue', '/applications', '/listings', '/companies', '/outreach', '/resumes', '/applications/1']) await go(p);
  assert.deepEqual(errors, []);
});
