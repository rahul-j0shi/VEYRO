import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync as DB } from 'node:sqlite';

// Loaded at runtime so the bundler never tries to resolve node:sqlite.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

export const REPO_ROOT = join(/* turbopackIgnore: true */ process.cwd(), '..');
export const DB_PATH = process.env.VEYRO_DB || join(REPO_ROOT, 'data', 'veyro.db');

export function dbExists() {
  return existsSync(DB_PATH);
}

// Read-only: every write goes through the veyro CLI (lib/cli.ts), where the gates live.
export function read<T = Record<string, unknown>>(sql: string, ...args: (string | number | null)[]): T[] {
  const db: DB = new DatabaseSync(DB_PATH, { readOnly: true });
  try {
    // node:sqlite rows have a null prototype; React can't hand those to client components
    return db.prepare(sql).all(...args).map((row) => ({ ...row })) as T[];
  } finally {
    db.close();
  }
}

export function one<T = Record<string, unknown>>(sql: string, ...args: (string | number | null)[]): T | undefined {
  return read<T>(sql, ...args)[0];
}

export function count(sql: string, ...args: (string | number | null)[]): number {
  return Number((one<{ n: number }>(sql, ...args))?.n ?? 0);
}

export function blob(sql: string, ...args: (string | number | null)[]): Uint8Array | null {
  const db: DB = new DatabaseSync(DB_PATH, { readOnly: true });
  try {
    const row = db.prepare(sql).get(...args) as { b?: Uint8Array } | undefined;
    return row?.b ?? null;
  } finally {
    db.close();
  }
}
