// Where each board's last fetch stopped, so the next one reads only what's new.
// { last_posted_at, last_seen_ids: [...] } per (connector, query).
import { now } from '../../db/index.mjs';

export function getCursor(db, connector, query = '') {
  const r = db.prepare('SELECT last_posted_at, last_seen_ids, fetched_at FROM fetch_cursors WHERE connector = ? AND query = ?').get(connector, query);
  return r ? { lastPostedAt: r.last_posted_at, lastSeenIds: JSON.parse(r.last_seen_ids ?? '[]'), fetchedAt: r.fetched_at } : null;
}

export function setCursor(db, connector, query = '', { lastPostedAt = null, lastSeenIds = [] } = {}) {
  db.prepare(`INSERT INTO fetch_cursors (connector, query, last_posted_at, last_seen_ids, fetched_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(connector, query) DO UPDATE SET last_posted_at = excluded.last_posted_at, last_seen_ids = excluded.last_seen_ids, fetched_at = excluded.fetched_at`)
    .run(connector, query, lastPostedAt, JSON.stringify(lastSeenIds.slice(0, 200)), now());
}

/** Keep only items newer than the cursor (by posted date, then by id not seen before). */
export function newSince(items, cursor, { id = (x) => x.id, posted = (x) => x.posted_at } = {}) {
  if (!cursor) return items;
  const seen = new Set(cursor.lastSeenIds ?? []);
  return items.filter((x) => {
    if (seen.has(String(id(x)))) return false;
    const p = posted(x);
    return !cursor.lastPostedAt || !p || p >= cursor.lastPostedAt;
  });
}
