// Snapshots of the database. The DB is the only copy of the truth, so `veyro backup` and
// every apply run (at most once a day) copy it to data/backups/, keeping the newest 14.
// Copies made by hand (any other name) are never counted or pruned.
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from '../config/paths.mjs';

const OURS = /^veyro-\d{4}-\d{2}-\d{2}T[\d-]+Z\.db$/;

/** VEYRO's own snapshots in a folder, newest first. */
const snapshots = (dir) => readdirSync(dir).filter((f) => OURS.test(f)).sort().reverse();

export function backup(db, { keep = 14, dir = join(DATA_DIR, 'backups') } = {}) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `veyro-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  for (const f of snapshots(dir).slice(keep)) rmSync(join(dir, f));
  return file;
}

// At most one automatic backup per day, taken before an apply run.
export function dailyBackup(db, { dir = join(DATA_DIR, 'backups') } = {}) {
  mkdirSync(dir, { recursive: true });
  const [latest] = snapshots(dir);
  if (latest && Date.now() - statSync(join(dir, latest)).mtimeMs < 86_400_000) return null;
  return backup(db, { dir });
}
