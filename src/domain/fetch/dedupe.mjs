// The same job on several boards (Naukri, LinkedIn and the company's own Greenhouse) is one job.
// A fingerprint is the normalised company + normalised title; a later copy of a job VEYRO already
// has is skipped as a duplicate, and when the copy is the company's own ATS posting, its link
// becomes the earlier listing's apply link (applying on the company site beats a board).
import { tx } from '../../db/index.mjs';
import { normalizeCompany } from '../../utils/text.mjs';

const TITLE_NOISE = /\b(remote|hybrid|onsite|on-site|full[- ]time|contract|india|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|noida|gurugram|gurgaon|chennai|urgent|hiring|immediate joiner[s]?)\b|\(.*?\)|\[.*?\]|[-–|,/].*$/gi;
export const normTitle = (t) => String(t ?? '').toLowerCase().replace(TITLE_NOISE, ' ').replace(/\bsr\.?\b/g, 'senior').replace(/[^a-z0-9+#]+/g, ' ').trim();
export const fingerprintOf = (l) => (l.company_name && l.title ? `${normalizeCompany(l.company_name)}|${normTitle(l.title)}` : null);

const isAts = (c) => String(c).startsWith('ats');

export function dedupeListings(db) {
  const fresh = db.prepare(`SELECT id, connector, url, company_name, title FROM listings WHERE fingerprint IS NULL`).all();
  const setFp = db.prepare('UPDATE listings SET fingerprint = ? WHERE id = ?');
  const twin = db.prepare(`SELECT id, connector, url, apply_url FROM listings WHERE fingerprint = ? AND id != ? AND id < ?
    AND status NOT IN ('skip','stale','closed') ORDER BY id LIMIT 1`);
  const skip = db.prepare(`UPDATE listings SET status = 'skip', skip_reason = ? WHERE id = ? AND status IN ('new','seen')`);
  const applyVia = db.prepare('UPDATE listings SET apply_url = ? WHERE id = ? AND apply_url IS NULL');
  const counts = { fingerprinted: 0, duplicates: 0, atsLinks: 0 };
  return tx(db, () => { // one transaction: a big first scan is tens of thousands of small writes
    for (const l of fresh) {
      const fp = fingerprintOf(l);
      if (!fp) continue;
      setFp.run(fp, l.id);
      counts.fingerprinted++;
      const t = twin.get(fp, l.id, l.id);
      if (!t) continue;
      if (skip.run(`duplicate of #${t.id} on ${t.connector}`, l.id).changes) counts.duplicates++;
      if (isAts(l.connector) && !isAts(t.connector) && applyVia.run(l.url, t.id).changes) counts.atsLinks++;
    }
    return counts;
  });
}
