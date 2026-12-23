// Shared by every command module.
import { readFileSync } from 'node:fs';
import { openDb } from '../db/index.mjs';
import { logEvent } from '../domain/inbox/index.mjs';

export { flags } from '../utils/args.mjs';

// JSON payload from an argument, or from stdin when the argument is "-"
export const payload = (arg) => JSON.parse(arg === '-' || arg === undefined ? readFileSync(0, 'utf8') : arg);
// Indented for a person at a terminal, one line for a program or a Claude session reading it (fewer tokens).
export const print = (v) => console.log(JSON.stringify(v, null, process.stdout.isTTY ? 2 : 0));

/** The UI-started run this command belongs to, or null. */
export const currentRun = () => (process.env.VEYRO_RUN ? Number(process.env.VEYRO_RUN) : null);

/** A line in that run's live log, written by the command itself so the session needn't report it. */
export function logRun(db, level, text, run = currentRun()) {
  if (run && db.prepare('SELECT 1 FROM runs WHERE id = ?').get(run)) logEvent(db, run, level, text);
}

export function withDb(fn) {
  const db = openDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}
