// Key/value settings in the settings table: budgets set from the UI or CLI, the kill
// switch, per-board preferences, sign-in state.
const now = () => new Date().toISOString();

export function getSetting(db, key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
}

export function setSetting(db, key, value) {
  db.prepare(`INSERT INTO settings (key, value, updated_at) VALUES (?,?,?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(key, value, now());
}

export function deleteSetting(db, key) {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

/** Settings whose key starts with `prefix`, as { key: value }. */
export function settingsLike(db, prefix) {
  return Object.fromEntries(db.prepare('SELECT key, value FROM settings WHERE key LIKE ?').all(`${prefix}%`).map((r) => [r.key, r.value]));
}
