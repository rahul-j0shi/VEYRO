import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT } from '../config/paths.mjs';
import { now } from '../utils/time.mjs';
import { sha256 } from '../utils/hash.mjs';
import { normalizeCompany } from '../utils/text.mjs';
import { splitLocation } from '../utils/listing.mjs';

// Re-exported: many modules take these from the db module.
export { now, sha256, normalizeCompany };

export const DEFAULT_DB_PATH = process.env.VEYRO_DB || join(REPO_ROOT, 'data', 'veyro.db');
const DB_DIR = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(DB_DIR, 'migrations');

// schema.sql is version 1 and never changes; migrations/NNN-*.sql are 2, 3, ...
const migrations = () =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}-.+\.sql$/.test(f))
    .sort()
    .map((f) => ({ version: Number(f.slice(0, 3)), file: join(MIGRATIONS_DIR, f) }));

export const SCHEMA_VERSION = Math.max(1, ...migrations().map((m) => m.version));

export function openDb(path = DEFAULT_DB_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;'); // the timeout first: switching to WAL needs a lock too
  migrate(db);
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

function migrate(db) {
  db.exec(readFileSync(join(DB_DIR, 'schema.sql'), 'utf8'));
  let version = db.prepare('SELECT MAX(version) AS v FROM schema_version').get()?.v ?? 0;
  if (!version) {
    db.prepare('INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (1, ?)').run(now());
    version = 1;
  }
  for (const m of migrations().filter((x) => x.version > version)) {
    // Table rebuilds need foreign keys off, and the pragma is a no-op inside a transaction.
    db.exec('PRAGMA foreign_keys = OFF;');
    // Commands start side by side (the UI runs several at once), so take the write lock first, then look
    // again: whoever waited finds the work done.
    db.exec('BEGIN IMMEDIATE');
    try {
      if (db.prepare('SELECT 1 FROM schema_version WHERE version = ?').get(m.version)) {
        db.exec('COMMIT');
        continue;
      }
      db.exec(readFileSync(m.file, 'utf8'));
      const broken = db.prepare('PRAGMA foreign_key_check').all();
      if (broken.length) throw new Error(`migration ${m.version} broke ${broken.length} foreign keys`);
      db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(m.version, now());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`migration ${m.file}: ${err.message}`);
    }
  }
}

let savepointSeq = 0;

// Savepoints instead of BEGIN/COMMIT so a step can run inside another step's transaction.
export function tx(db, fn) {
  const name = `sp${++savepointSeq}`;
  db.exec(`SAVEPOINT ${name}`);
  try {
    const out = fn();
    db.exec(`RELEASE ${name}`);
    return out;
  } catch (err) {
    db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
    throw err;
  }
}

export function upsertCompany(db, c) {
  const key = normalizeCompany(c.name);
  if (!key) return null;
  const t = now();
  const existing = db.prepare('SELECT id FROM companies WHERE normalized_name = ?').get(key);
  if (existing) {
    db.prepare(`UPDATE companies SET
        website = COALESCE(?, website), yc_id = COALESCE(?, yc_id), yc_batch = COALESCE(?, yc_batch),
        yc_status = COALESCE(?, yc_status), yc_page = COALESCE(?, yc_page), hiring = COALESCE(?, hiring),
        team_size = COALESCE(?, team_size), location = COALESCE(?, location), country = COALESCE(?, country),
        one_liner = COALESCE(?, one_liner), ats_provider = COALESCE(?, ats_provider),
        ats_board_url = COALESCE(?, ats_board_url), updated_at = ?
      WHERE id = ?`).run(
      c.website ?? null, c.yc_id ?? null, c.yc_batch ?? null, c.yc_status ?? null, c.yc_page ?? null,
      c.hiring ?? null, c.team_size ?? null, c.location ?? null, c.country ?? null, c.one_liner ?? null,
      c.ats_provider ?? null, c.ats_board_url ?? null, t, existing.id);
    return existing.id;
  }
  const r = db.prepare(`INSERT INTO companies (name, normalized_name, website, source, yc_id, yc_batch, yc_status,
      yc_page, hiring, team_size, location, country, one_liner, ats_provider, ats_board_url, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    c.name, key, c.website ?? null, c.source ?? 'manual', c.yc_id ?? null, c.yc_batch ?? null,
    c.yc_status ?? null, c.yc_page ?? null, c.hiring ?? null, c.team_size ?? null, c.location ?? null,
    c.country ?? null, c.one_liner ?? null, c.ats_provider ?? null, c.ats_board_url ?? null, t, t);
  return Number(r.lastInsertRowid);
}

// Insert a new listing or refresh last_seen_at on a known one. Returns { id, isNew }.
export function upsertListing(db, l, runId = null) {
  const t = now();
  const card = splitLocation(l.location, new Date(l.first_seen_at ?? t));
  l = { ...l, location: card.location, posted_at: l.posted_at ?? card.posted, salary_text: l.salary_text ?? card.salary };
  const existing = db.prepare('SELECT id FROM listings WHERE url = ?').get(l.url);
  if (existing) {
    db.prepare(`UPDATE listings SET last_seen_at = ?, jd_text = COALESCE(jd_text, ?),
        apply_url = COALESCE(apply_url, ?), posted_at = COALESCE(posted_at, ?),
        min_years = COALESCE(min_years, ?), max_years = COALESCE(max_years, ?) WHERE id = ?`)
      .run(t, l.jd_text ?? null, l.apply_url ?? null, l.posted_at ?? null, l.min_years ?? null, l.max_years ?? null, existing.id);
    return { id: existing.id, isNew: false };
  }
  const companyId = l.company_name ? upsertCompany(db, { name: l.company_name, source: l.company_source ?? 'board' }) : null;
  const r = db.prepare(`INSERT INTO listings (connector, external_id, url, apply_url, company_id, company_name, title,
      location, region, work_mode, employment_type, salary_text, min_years, max_years, visa_text, apply_method, posted_at, jd_text,
      status, priority, fit_score, fit_reason, skip_reason, fingerprint, source_run_id, first_seen_at, last_seen_at, extra_json)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    l.connector, l.external_id ?? null, l.url, l.apply_url ?? null, companyId, l.company_name ?? null,
    l.title ?? null, l.location ?? null, l.region ?? null, l.work_mode ?? null, l.employment_type ?? null,
    l.salary_text ?? null, l.min_years ?? null, l.max_years ?? null, l.visa_text ?? null, l.apply_method ?? 'unknown',
    l.posted_at ?? null, l.jd_text ?? null, l.status ?? 'new', l.priority ?? null, l.fit_score ?? null,
    l.fit_reason ?? null, l.skip_reason ?? null, l.fingerprint ?? null, runId, l.first_seen_at ?? t, t,
    l.extra ? JSON.stringify(l.extra) : null);
  return { id: Number(r.lastInsertRowid), isNew: true };
}

// Store a file-like artifact. Text goes to content_text, bytes to content_blob.
export function putDocument(db, { kind, title, mime, content, source_path = null, listing_id = null, application_id = null }) {
  const isText = typeof content === 'string';
  const buf = isText ? Buffer.from(content, 'utf8') : content;
  const hash = sha256(buf);
  const existing = db.prepare('SELECT id FROM documents WHERE kind = ? AND sha256 = ?').get(kind, hash);
  if (existing) return existing.id;
  const r = db.prepare(`INSERT INTO documents (kind, title, mime, content_text, content_blob, sha256, size_bytes,
      source_path, listing_id, application_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    kind, title, mime, isText ? content : null, isText ? null : buf, hash, buf.length,
    source_path, listing_id, application_id, now());
  return Number(r.lastInsertRowid);
}

// pid: the process doing the work, so a run that dies with it can be closed (pipelines/agent.mjs reapDeadRuns).
export function startRun(db, pipeline, connector = null, pid = null) {
  const r = db.prepare('INSERT INTO runs (pipeline, connector, started_at, pid) VALUES (?,?,?,?)').run(pipeline, connector, now(), pid);
  return Number(r.lastInsertRowid);
}

export function finishRun(db, id, status, summary) {
  db.prepare('UPDATE runs SET finished_at = ?, status = ?, summary_json = ? WHERE id = ?')
    .run(now(), status, summary ? JSON.stringify(summary) : null, id);
}
