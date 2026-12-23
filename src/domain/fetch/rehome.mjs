// Listings can outlive the source they came from (a connector that was renamed or removed). Nothing
// would apply to them then, so each one moves to the connector its URL belongs to.
import { tx } from '../../db/index.mjs';

/** @param {{ known: string[], route: (url: string) => string }} o @returns {number} listings moved */
export function rehomeListings(db, { known, route }) {
  const ids = new Set([...known, 'manual']);
  const orphans = db.prepare('SELECT DISTINCT connector FROM listings').all().map((r) => r.connector)
    .filter((c) => !ids.has(c) && !ids.has(c.split(':')[0]));
  let moved = 0;
  tx(db, () => {
    const set = db.prepare('UPDATE listings SET connector = ? WHERE id = ?');
    for (const c of orphans) {
      for (const l of db.prepare('SELECT id, url FROM listings WHERE connector = ?').all(c)) {
        set.run(route(l.url), l.id);
        moved++;
      }
    }
  });
  return moved;
}
