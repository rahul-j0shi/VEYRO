// Shared by every command module.
import { readFileSync } from 'node:fs';
import { openDb } from '../db/index.mjs';

export { flags } from '../utils/args.mjs';

// JSON payload from an argument, or from stdin when the argument is "-"
export const payload = (arg) => JSON.parse(arg === '-' || arg === undefined ? readFileSync(0, 'utf8') : arg);
export const print = (v) => console.log(JSON.stringify(v, null, 2));

export function withDb(fn) {
  const db = openDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}
