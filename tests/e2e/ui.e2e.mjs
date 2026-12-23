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
import { REPO_ROOT } from '../../src/config/paths.mjs';
import { DEFAULT_DB_PATH } from '../../src/db/index.mjs';

const BASE = process.env.VEYRO_UI_URL ?? 'http://localhost:4317';
const PAGE = 50;
const db = new DatabaseSync(DEFAULT_DB_PATH, { readOnly: true });
const n = (sql, ...a) => Number(db.prepare(sql).get(...a).n);
const fmt = (x) => x.toLocaleString('en-US');
const QUEUE_WHERE = `l.status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`;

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
  await page.getByText('No jobs match.').waitFor();
  assert.equal(await page.getByTestId('range').count(), 0);
});

test('inbox: ready-to-apply total and region filter match the DB', async () => {
  await go('/inbox');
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

// A throwaway application for tests that need one (the real table may be empty); removed afterwards.
function tempApplication() {
  const { id } = JSON.parse(cli('record', 'application', JSON.stringify({ company: 'E2E Test Co', role: 'Backend Engineer', status: 'SKIP', notes: 'e2e', url: 'https://e2e.test/job' })));
  return {
    id,
    remove() {
      const w = new DatabaseSync(DEFAULT_DB_PATH);
      w.prepare('DELETE FROM application_events WHERE application_id = ?').run(id);
      w.prepare('DELETE FROM applications WHERE id = ?').run(id);
      w.close();
    },
  };
}

test('applications: status filter, search, detail and 404', async () => {
  const temp = tempApplication();
  try {
  await go('/applications');
  // the default view counts only what was sent; skips and failed attempts stay out
  const sent = n(`SELECT COUNT(*) n FROM applications WHERE status IN ('Applied','Responded','Assessment','Interview','Offer','Hired','Rejected')`);
  if (sent) assert.match(await range(), new RegExp(` of ${sent}$`));
  assert.equal(await page.getByText('E2E Test Co').count(), 0, 'a skipped row is not in the default view');

  const discarded = n(`SELECT COUNT(*) n FROM applications WHERE status = 'Discarded'`);
  await page.getByLabel('status').selectOption('Discarded');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/status=Discarded/);
  assert.equal(await rows().count(), discarded);

  const app = db.prepare(`SELECT id, company_name AS c FROM applications ORDER BY id DESC LIMIT 1`).get();
  await go(`/applications?status=all&q=${encodeURIComponent(app.c)}`);
  await page.getByRole('link', { name: app.c }).first().click();
  await page.waitForURL(new RegExp(`/applications/${app.id}$`));
  await page.getByText('History').waitFor();
  assert.equal(n('SELECT COUNT(*) n FROM application_events WHERE application_id = ?', app.id) > 0, true);

  const missing = await page.goto(`${BASE}/applications/99999999`);
  assert.equal(missing.status(), 404);
  } finally {
    temp.remove();
  }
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

const cli = (...a) => execFileSync(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...a], { cwd: REPO_ROOT, encoding: 'utf8' });
const live = () => new DatabaseSync(DEFAULT_DB_PATH, { readOnly: true });
const until = async (fn, ms = 60_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('timed out waiting');
};

let uiRun;

test('runs: an offline find started from the UI streams its log and finishes', async () => {
  await go('/runs');
  await page.getByLabel('Triage new roles with Haiku').uncheck();
  await page.getByLabel('Offline (re-read saved pages only)').check();
  await page.getByRole('button', { name: 'Run find' }).click();
  await page.waitForURL(/\/runs\/\d+$/);
  uiRun = Number(page.url().split('/').pop());
  await page.getByTestId('log').getByText('Started find').waitFor();
  await until(() => live().prepare('SELECT status FROM runs WHERE id = ?').get(uiRun).status !== 'running');
  assert.equal(live().prepare('SELECT status FROM runs WHERE id = ?').get(uiRun).status, 'ok');
  await page.getByTestId('log').getByText('Finished').waitFor({ timeout: 15_000 });
  assert.equal(live().prepare(`SELECT COUNT(*) n FROM screenings WHERE stage = 'triage' AND created_at > (SELECT started_at FROM runs WHERE id = ?)`).get(uiRun).n, 0, 'triage was off');
});

test('inbox: a waiting run is released by Done in the UI', async () => {
  const child = spawn(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), 'ask', JSON.stringify({ kind: 'action', text: 'e2e: press Done' }), '--wait', '120'],
    { cwd: REPO_ROOT, env: { ...process.env, VEYRO_RUN: String(uiRun) } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const exited = new Promise((r) => child.on('close', r));
  await until(() => live().prepare(`SELECT id FROM prompts WHERE status = 'waiting' AND text = 'e2e: press Done'`).get());
  await go('/inbox');
  await page.getByRole('heading', { name: /^A run is waiting for you/ }).waitFor();
  const card = page.getByTestId('prompt').filter({ hasText: 'e2e: press Done' });
  await card.getByRole('button', { name: 'Done, continue' }).click();
  await page.getByRole('status').waitFor(); // the message shows, then leaves the address bar
  assert.equal(await exited, 0);
  assert.doesNotMatch(page.url(), /ok=/);
  assert.equal(JSON.parse(out).status, 'done');
});

test('inbox: profile gaps match the profile schema', async () => {
  const ask = JSON.parse(cli('profile', 'schema')).ask;
  await go('/inbox');
  if (ask.length) assert.match(await page.getByText(/^Profile gaps/).textContent(), new RegExp(`\\(${ask.length}\\)`));
});

test('settings: a per-board budget saves and clears', async () => {
  const key = 'budget:applications.per-day:shine';
  const label = 'applications.per-day:shine';
  const value = () => live().prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
  const original = value();
  try {
    await go('/settings');
    await page.getByLabel(label).fill('7');
    await page.getByRole('button', { name: 'Save budgets' }).click();
    await until(() => value() === '7', 15_000);
    await go('/settings');
    assert.equal(await page.getByLabel(label).inputValue(), '7');
    await page.getByLabel(label).fill('');
    await page.getByRole('button', { name: 'Save budgets' }).click();
    await until(() => value() === null, 15_000);
  } finally {
    if (original) cli('set', key, original);
    else if (value() !== null) cli('unset', key);
  }
});

test('outreach: a lead is written, saved as a draft, and send reports Gmail state', async () => {
  const target = `e2e-${Date.now()}@example.invalid`; // .invalid never delivers
  const id = JSON.parse(cli('record', 'outreach', JSON.stringify({ kind: 'email_application', target, body: 'e2e lead text', status: 'needs_you' }))).id;
  try {
    await go('/outreach?status=needs_you');
    const row = page.getByTestId('outreach-row').filter({ hasText: target });
    await row.getByText('Write the message').click();
    await row.getByLabel('subject').fill('e2e subject');
    await row.getByLabel('body').fill('e2e body');
    await row.getByLabel('resume').selectOption({ index: 1 });
    await row.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved').waitFor();
    const o = live().prepare('SELECT status, subject, resume_variant_id FROM outreach WHERE id = ?').get(id);
    assert.deepEqual({ ...o, resume_variant_id: o.resume_variant_id !== null }, { status: 'drafted', subject: 'e2e subject', resume_variant_id: true });
    if (!process.env.GMAIL_APP_PASSWORD) {
      await go('/outreach?status=drafted');
      const draft = page.getByTestId('outreach-row').filter({ hasText: target });
      await draft.getByRole('button', { name: 'Send now' }).click();
      assert.equal(live().prepare('SELECT status FROM outreach WHERE id = ?').get(id).status, 'drafted', 'one press sends nothing');
      await draft.getByRole('button', { name: `Send to ${target}` }).click();
      await page.getByRole('alert').getByText(/Gmail is not set up/).waitFor();
      assert.equal(live().prepare('SELECT status FROM outreach WHERE id = ?').get(id).status, 'drafted');
    }
  } finally {
    const w = new DatabaseSync(DEFAULT_DB_PATH);
    w.prepare('DELETE FROM outreach WHERE id = ?').run(id);
    w.close();
  }
});

test('profile: facts, computed experience and file editors load', async () => {
  const me = JSON.parse(cli('me'));
  await go('/profile');
  await page.getByText(me.computed.experience.text, { exact: true }).waitFor();
  assert.equal(await page.getByLabel('identity.full_name', { exact: true }).inputValue(), me.identity.full_name);
  await go('/profile?tab=cv');
  assert.ok((await page.getByLabel('cv.md').inputValue()).length > 200);
  await go('/profile?tab=resumes');
  assert.ok(await page.getByRole('button', { name: 'Save and rebuild PDF' }).count() >= 1);
});

test('boards: every board is shown and the queue respects the experience band', async () => {
  const band = JSON.parse(cli('me')).targets.experience_band;
  const above = live().prepare(`SELECT COUNT(*) n FROM listings WHERE status = 'fit' AND min_years > ?`).get(band.max).n;
  assert.equal(above, 0, `fit roles asking more than ${band.max} yrs`);
  await go('/boards');
  for (const id of ['ats', 'yc', 'naukri', 'linkedin', 'instahyre', 'wellfound', 'foundit', 'indeed', 'glassdoor', 'hirist', 'hackajob', 'cutshort', 'shine', 'uplers', 'arc', 'google-jobs']) {
    await page.getByTestId(`board-${id}`).waitFor();
  }
  const ats = live().prepare(`SELECT COUNT(*) n FROM listings WHERE connector = 'ats'`).get().n;
  assert.match(await page.getByTestId('board-ats').textContent(), new RegExp(fmt(ats)));
});

test('board page: tabs count the DB, filters keep the tab, Scan and Apply are there', async () => {
  const NA = `NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`;
  const fit = live().prepare(`SELECT COUNT(*) n FROM listings l WHERE connector = 'wellfound' AND status = 'fit' AND ${NA}`).get().n;
  const skip = live().prepare(`SELECT COUNT(*) n FROM listings l WHERE connector = 'wellfound' AND status IN ('skip','stale','closed')`).get().n;
  await go('/boards/wellfound');
  const tabs = page.getByTestId('board-views');
  assert.match(await tabs.getByRole('link', { name: /^To apply/ }).textContent(), new RegExp(fmt(fit)));
  assert.match(await tabs.getByRole('link', { name: /^Skipped/ }).textContent(), new RegExp(fmt(skip)));
  if (fit) assert.equal(await rows().count(), Math.min(PAGE, fit));
  // job boards: a single one-pass button, no separate scan
  await page.getByRole('button', { name: 'Scan & Apply' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Scan', exact: true }).count(), 0);
  await tabs.getByRole('link', { name: /^Skipped/ }).click();
  await page.waitForURL(/view=skip/);
  await page.getByLabel('region').selectOption('india');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.waitForURL(/region=india/);
  const url = new URL(page.url());
  assert.equal(url.searchParams.get('view'), 'skip', 'the tab survives a filter');
  const n = live().prepare(`SELECT COUNT(*) n FROM listings WHERE connector = 'wellfound' AND status IN ('skip','stale','closed') AND region = 'india'`).get().n;
  if (n) assert.match(await range(), new RegExp(` of ${fmt(n)}$`));
  assert.equal((await page.goto(`${BASE}/boards/not-a-board`)).status(), 404);
  await go('/boards/yc');
  await page.getByRole('button', { name: 'Refresh' }).waitFor();
  await page.getByRole('button', { name: 'Apply', exact: true }).waitFor();
  await go('/boards/google-jobs');
  await page.getByRole('button', { name: 'Scan', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Apply/ }).count(), 0);
});

test('sign-in checklist: a signed-out board blocks Scan & Apply until marked signed in', async () => {
  const key = 'login:shine';
  const value = () => live().prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
  const original = value();
  try {
    cli('login', 'set', 'shine', 'out', 'e2e test');
    await go('/boards');
    await page.getByTestId('signin-checklist').waitFor();
    const card = page.getByTestId('board-shine');
    await card.getByText('not signed in', { exact: true }).waitFor();
    assert.ok(await card.getByRole('button', { name: 'Scan & Apply' }).isDisabled());
    await go('/runs');
    assert.ok(await page.locator('input[name="boards"][value="shine"]').isDisabled(), 'Runs leaves a signed-out board unpickable');
    await go('/boards/shine');
    await page.getByTestId('signed-out-note').waitFor();
    assert.ok(await page.getByRole('button', { name: 'Scan & Apply' }).isDisabled());
    await page.getByTestId('signin-shine').getByRole('button', { name: "I've signed in" }).click();
    await until(() => JSON.parse(value() ?? '{}').state === 'in', 15_000);
    await page.getByText(/marked signed in/).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Scan & Apply' }).isEnabled());
    assert.equal(await page.getByTestId('signed-out-note').count(), 0);
  } finally {
    if (original) cli('set', key, original);
    else cli('unset', key);
  }
});

test('no page logs a console error', async () => {
  const temp = tempApplication();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
  for (const p of ['/', '/runs', '/boards', '/boards/yc', '/boards/naukri?view=all', '/boards/ats?view=skip', `/runs/${uiRun ?? 1}`, '/inbox', '/applications', '/listings', '/companies', '/outreach',
    '/resumes', '/profile', '/profile?tab=answers', '/profile?tab=templates', '/profile?tab=resumes', '/settings', `/applications/${temp.id}`]) await go(p);
  temp.remove();
  assert.deepEqual(errors, []);
});
