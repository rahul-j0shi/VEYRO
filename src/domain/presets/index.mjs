// Run presets: a name for a set of run settings, started with one click from the Runs page.
import { now } from '../../db/index.mjs';

const PIPELINES = ['find', 'research', 'apply', 'reachout', 'logins'];
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._:&()-]{0,59}$/u;

export function savePreset(db, { name, pipeline, params = {} }) {
  const n = String(name ?? '').trim();
  if (!NAME.test(n)) throw new Error('give the preset a short name (letters, numbers, spaces)');
  if (!PIPELINES.includes(pipeline)) throw new Error(`unknown run type "${pipeline}"`);
  const { resume, resumedFrom, pause, sites, ...keep } = params; // never save one run's own state
  db.prepare(`INSERT INTO run_presets (name, pipeline, params_json, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET pipeline = excluded.pipeline, params_json = excluded.params_json`).run(n, pipeline, JSON.stringify(keep), now());
  return getPreset(db, n);
}

export function getPreset(db, name) {
  const r = db.prepare('SELECT * FROM run_presets WHERE name = ?').get(String(name));
  return r ? { ...r, params: JSON.parse(r.params_json) } : null;
}

export const listPresets = (db) => db.prepare('SELECT * FROM run_presets ORDER BY name').all().map((r) => ({ ...r, params: JSON.parse(r.params_json) }));

export function deletePreset(db, name) {
  return { deleted: db.prepare('DELETE FROM run_presets WHERE name = ?').run(String(name)).changes };
}

/** Start a preset's run with startUiRun (passed in, so this module has no process side effects). */
export function runPreset(db, name, start) {
  const p = getPreset(db, name);
  if (!p) throw new Error(`no preset "${name}"`);
  const r = start(db, p.pipeline, p.params);
  db.prepare('UPDATE run_presets SET last_run_at = ? WHERE id = ?').run(now(), p.id);
  return { ...r, preset: p.name };
}
