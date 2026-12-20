// Snapshots of the database. The DB is the only copy of the truth, so `veyro backup` and
// every apply run (at most once a day) copy it to data/backups/, keeping the newest 14.
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../config/paths.mjs';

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
