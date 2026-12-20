// Per-board targeting, layered over the global profile (me.yml).
//   min_lpa:<board>    pay floor in LPA for that board (default: compensation.minimum_lpa)
//   apply_all:<board>  1 = apply to every related role in the experience band, not only strong fits
// Stored in the settings table, so the UI, the CLI and Scan & Apply runs all read the same values.
import { getSetting, setSetting } from '../applications/gates.mjs';

export function globalFloorLpa(me) {
  const n = Number(me?.compensation?.minimum_lpa);
  return Number.isFinite(n) ? n : 0; // ASK or blank: no floor yet
}

export function boardPrefs(db, me, board) {
  const global = globalFloorLpa(me);
  const own = board ? getSetting(db, `min_lpa:${board}`) : null;
  const minLpa = own != null && own !== '' ? Number(own) : global;
  return {
    board: board ?? null,
    min_lpa: minLpa,
    min_inr: minLpa * 100_000,
    min_lpa_source: own != null && own !== '' ? 'board' : 'global',
    global_min_lpa: global,
    apply_all: board ? getSetting(db, `apply_all:${board}`) === '1' : false,
  };
}

// Floor in INR for a listing's board; screening calls this once per row.
export function floorFor(db, me) {
  const cache = new Map();
  return (board) => {
    if (!cache.has(board)) cache.set(board, boardPrefs(db, me, board).min_inr);
    return cache.get(board);
  };
}

export function setBoardPref(db, board, key, value) {
  if (!/^[a-z][a-z0-9-]*$/.test(board)) throw new Error(`unknown board "${board}"`);
  if (key === 'min_lpa') {
    if (value === '' || value == null) return db.prepare('DELETE FROM settings WHERE key = ?').run(`min_lpa:${board}`);
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 500) throw new Error('min_lpa must be a number of lakhs per year (e.g. 10)');
    return setSetting(db, `min_lpa:${board}`, String(n));
  }
  if (key === 'apply_all') {
    const on = ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
    if (!on) return db.prepare('DELETE FROM settings WHERE key = ?').run(`apply_all:${board}`);
    return setSetting(db, `apply_all:${board}`, '1');
  }
  throw new Error(`unknown board setting "${key}" (min_lpa | apply_all)`);
}
