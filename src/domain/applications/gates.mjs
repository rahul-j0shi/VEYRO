// Hard gates for autonomous submits. A skill can drift; these can't.
// The only way to an 'Applied' row is claim() -> click -> confirm().
// Every limit comes from the budgets resolver (src/domain/budgets): settings, then
// veyro.config.yml, then the connector's own limits, then system defaults.
import { mkdirSync, readdirSync, rmSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { now, putDocument } from '../../db/index.mjs';
import { check, canonicalUrl } from './tracker.mjs';
import { REPO_ROOT } from '../../config/paths.mjs';
import { getSetting, setSetting } from '../../db/settings.mjs';
import { BUDGETS, resolveBudget } from '../budgets/index.mjs';

export { getSetting, setSetting };

// Kept for callers that read the old constants; the values live in BUDGETS now.
export const DEFAULTS = Object.freeze({
  capPerRun: BUDGETS['applications.per-run'].default,
  capPerDay: BUDGETS['applications.per-day'].default,
  minGapSeconds: BUDGETS['applications.min-gap-seconds'].default,
});
export const WEEKLY_CAPS = Object.freeze({ yc: 5 });

// Statuses that hold a slot against caps (a claimed-but-unconfirmed submit counts).
const COUNTS = `('Submitting','Applied','DryRun')`;

export const stop = (db, reason = 'stopped by Rahul') => setSetting(db, 'kill', reason);
export const go = (db) => db.prepare(`DELETE FROM settings WHERE key = 'kill'`).run();

// caps: { default: 10, naukri: 20, ... }
// caps given here are this run's per-board caps; boards without one use applications.per-run.
export function startApplyRun(db, { caps = {}, dryRun = false } = {}) {
  const r = db.prepare(`INSERT INTO runs (pipeline, started_at, caps_json, dry_run) VALUES ('apply', ?, ?, ?)`)
    .run(now(), JSON.stringify(caps), dryRun ? 1 : 0);
  return Number(r.lastInsertRowid);
}

function runFor(db, id) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(id);
  if (!run) throw new Error(`no run ${id}`);
  return run;
}

/**
 * Reserve one submit. Returns { ok: true, application, dry_run } or
 * { ok: false, reasons, retry_after_seconds? }.
 */
export function claim(db, a, at = Date.now()) {
  for (const k of ['run', 'company', 'role', 'connector', 'url']) {
    if (!a[k]) throw new Error(`claim needs ${k}`);
  }
  const run = runFor(db, Number(a.run));
  if (run.pipeline !== 'apply' || run.status !== 'running') throw new Error(`run ${run.id} is not a running apply run`);

  const kill = getSetting(db, 'kill');
  if (kill) return { ok: false, reasons: [`kill switch is on: ${kill} (veyro go to clear)`] };
  a = { ...a, url: canonicalUrl(db, a.url) };

  const { reasons } = check(db, { company: a.company, title: a.role, url: a.url }, at);

  const caps = JSON.parse(run.caps_json ?? '{}');
  const cap = caps[a.connector] ?? caps.default ?? resolveBudget(db, 'applications.per-run', a.connector).value;
  const inRun = db.prepare(`SELECT COUNT(*) AS n FROM applications WHERE run_id = ? AND connector = ? AND status IN ${COUNTS}`)
    .get(run.id, a.connector).n;
  if (cap != null && inRun >= cap) reasons.push(`cap reached for ${a.connector} in this run (${inRun}/${cap})`);

  const since = new Date(at - 86_400_000).toISOString();
  const day = resolveBudget(db, 'applications.per-day', a.connector);
  const today = db.prepare(`SELECT COUNT(*) AS n FROM applications WHERE connector = ? AND status IN ('Submitting','Applied') AND created_at >= ?`)
    .get(a.connector, since).n;
  if (day.value != null && today >= day.value) reasons.push(`${a.connector}: ${today} submits in the last 24h (daily cap ${day.value}, ${day.source})`);

  const week = resolveBudget(db, 'applications.per-week', a.connector);
  if (week.value != null) {
    const weekSince = new Date(at - 7 * 86_400_000).toISOString();
    const n = db.prepare(`SELECT COUNT(*) AS n FROM applications WHERE connector = ? AND status IN ('Submitting','Applied') AND created_at >= ?`)
      .get(a.connector, weekSince).n;
    if (n >= week.value) {
      reasons.push(week.source === 'connector default'
        ? `${a.connector}: ${n} submits in the last 7 days (the board allows ${week.value} a week)`
        : `${a.connector}: ${n} submits in the last 7 days (weekly cap ${week.value}, ${week.source})`);
    }
  }

  const total = resolveBudget(db, 'applications.total-per-day');
  if (total.value != null) {
    const all = db.prepare(`SELECT COUNT(*) AS n FROM applications WHERE status IN ('Submitting','Applied') AND created_at >= ?`).get(since).n;
    if (all >= total.value) reasons.push(`${all} submits across all boards in the last 24h (total daily cap ${total.value}, ${total.source})`);
  }

  if (reasons.length) return { ok: false, reasons };

  const gap = resolveBudget(db, 'applications.min-gap-seconds', a.connector).value ?? 0;
  const last = db.prepare(`SELECT MAX(created_at) AS t FROM applications WHERE connector = ? AND status IN ${COUNTS}`).get(a.connector).t;
  if (last) {
    const wait = Math.ceil(gap - (at - Date.parse(last)) / 1000);
    if (wait > 0) return { ok: false, reasons: [`pacing: wait ${wait}s before the next ${a.connector} submit`], retry_after_seconds: wait };
  }

  let listingId = db.prepare('SELECT id FROM listings WHERE url = ?').get(a.url)?.id ?? null;
  if (!listingId) {
    const t = now();
    listingId = Number(db.prepare(`INSERT INTO listings (connector, url, company_name, title, location, jd_text, status, first_seen_at, last_seen_at)
      VALUES (?,?,?,?,?,?,'fit',?,?)`).run(a.connector, a.url, a.company, a.role, a.location ?? null, a.jd_text ?? null, t, t).lastInsertRowid);
  } else if (a.jd_text) {
    db.prepare('UPDATE listings SET jd_text = COALESCE(jd_text, ?) WHERE id = ?').run(a.jd_text, listingId);
  }
  const variant = a.resume ? db.prepare('SELECT id FROM resume_variants WHERE slug = ?').get(a.resume)?.id ?? null : null;
  const t = new Date(at).toISOString();
  const id = Number(db.prepare(`INSERT INTO applications (listing_id, company_name, role, connector, channel, resume_variant_id, run_id,
      status, location, created_at, updated_at) VALUES (?,?,?,?,?,?,?, 'Submitting', ?,?,?)`).run(
    listingId, a.company, a.role, a.connector, a.channel ?? 'board', variant, run.id, a.location ?? null, t, t).lastInsertRowid);
  db.prepare(`INSERT INTO application_events (application_id, status, note, at) VALUES (?, 'Submitting', ?, ?)`).run(id, `run ${run.id}`, t);
  return { ok: true, application: id, dry_run: Boolean(run.dry_run) };
}

const OUTCOMES = new Set(['Applied', 'DryRun', 'Failed', 'NeedsInput', 'NeedsConsent', 'SKIP', 'External']);

/** Close a claim with what actually happened on the page. */
export function confirm(db, id, o) {
  const app = db.prepare('SELECT a.*, r.dry_run FROM applications a LEFT JOIN runs r ON r.id = a.run_id WHERE a.id = ?').get(Number(id));
  if (!app) throw new Error(`no application ${id}`);
  if (app.status !== 'Submitting') throw new Error(`application ${id} is ${app.status}, not Submitting`);
  if (!OUTCOMES.has(o.status)) throw new Error(`confirm status must be one of ${[...OUTCOMES].join(', ')}`);
  if (o.status === 'Applied' && app.dry_run) throw new Error('this is a dry run: confirm with DryRun, the form must not be submitted');
  if (o.status === 'Applied' && !o.confirmation) throw new Error('Applied needs the board\'s confirmation text');

  const t = now();
  db.prepare(`UPDATE applications SET status = ?, confirmation_text = ?, answers_json = ?, notes = COALESCE(?, notes),
      applied_at = ?, interview_at = COALESCE(?, interview_at), updated_at = ? WHERE id = ?`).run(
    o.status, o.confirmation ?? null, o.answers ? JSON.stringify(o.answers) : null, o.notes ?? null,
    o.status === 'Applied' ? t : null, o.interview_at ?? null, t, app.id);
  db.prepare('INSERT INTO application_events (application_id, status, note, at) VALUES (?,?,?,?)').run(app.id, o.status, o.notes ?? null, t);
  if (app.listing_id) {
    const listingStatus = { Applied: 'applied', SKIP: 'skip' }[o.status];
    if (listingStatus) db.prepare('UPDATE listings SET status = ? WHERE id = ?').run(listingStatus, app.listing_id);
  }
  if (o.screenshot) {
    putDocument(db, { kind: 'screenshot', title: `application-${app.id}.png`, mime: 'image/png',
      content: readFileSync(o.screenshot), source_path: o.screenshot, listing_id: app.listing_id, application_id: app.id });
  }
  return { id: app.id, status: o.status };
}

// Claims never confirmed (a crash or a lost tab): verify each on the board before anything else.
export const pending = (db) =>
  db.prepare(`SELECT a.id, a.run_id AS run, a.connector, a.company_name AS company, a.role, l.url, a.created_at
    FROM applications a LEFT JOIN listings l ON l.id = a.listing_id WHERE a.status = 'Submitting' ORDER BY a.created_at`).all();

const BACKUP_DIR = join(REPO_ROOT, 'data', 'backups');

export function backup(db, { keep = 14 } = {}) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const file = join(BACKUP_DIR, `veyro-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().reverse().slice(keep);
  for (const f of old) rmSync(join(BACKUP_DIR, f));
  return file;
}

// At most one automatic backup per day, taken before an apply run.
export function dailyBackup(db) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const latest = readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().pop();
  if (latest && Date.now() - statSync(join(BACKUP_DIR, latest)).mtimeMs < 86_400_000) return null;
  return backup(db);
}
