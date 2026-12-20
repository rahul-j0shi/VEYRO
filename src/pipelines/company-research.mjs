// Research inside fetch: for the companies behind the jobs worth applying to, find out who they
// are, what else they're hiring for, and where they publish an address, once, and reuse it for
// research.ttl-days. Code only: the company's own site, its ATS board, its GitHub and the
// postings VEYRO already has. Nothing here sends anything, guesses an address, or checks a
// mailbox (that's `veyro email verify`, on request).
//
// A job on any board gets this, so a Naukri or Hirist job's company is researched like a YC one.
// LinkedIn company and people lookups stay in the browser flows, under research.browser-per-day.
import { now } from '../db/index.mjs';
import { resolveBudget } from '../domain/budgets/index.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) VEYRO personal job search';
const META = /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']{20,400})["']/i;
const META_REV = /<meta[^>]+content=["']([^"']{20,400})["'][^>]*(?:name|property)=["'](?:description|og:description)["']/i;

async function aboutFrom(website, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(website, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 300_000);
    const m = META.exec(html) ?? META_REV.exec(html);
    return m ? m[1].replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim() : null;
  } catch {
    return null;
  }
}

/** Companies to research next: behind jobs you might apply to, best job first, not researched recently. */
export function researchQueue(db, { limit, ttlDays }) {
  return db.prepare(`SELECT c.id, c.name, c.website, MAX(COALESCE(s.total, 0)) AS best,
      (SELECT l2.apply_url FROM listings l2 WHERE l2.company_id = c.id AND l2.apply_url IS NOT NULL LIMIT 1) AS apply_url,
      (SELECT l3.url FROM listings l3 WHERE l3.company_id = c.id ORDER BY l3.id DESC LIMIT 1) AS job_url
    FROM companies c JOIN listings l ON l.company_id = c.id LEFT JOIN listing_scores s ON s.listing_id = l.id
    LEFT JOIN company_research r ON r.company_id = c.id
    WHERE l.status IN ('seen','fit','maybe') AND (s.total IS NULL OR s.total >= 50)
      AND (r.researched_at IS NULL OR julianday('now') - julianday(r.researched_at) > ?)
    GROUP BY c.id ORDER BY best DESC, c.id DESC LIMIT ?`).all(ttlDays, limit);
}

export const researchedToday = (db) =>
  db.prepare(`SELECT COUNT(*) n FROM company_research WHERE researched_at >= datetime('now', '-1 day')`).get().n;

/**
 * Research up to research.per-day companies (what's left of it today).
 * deps: { resolveWebsite, crawlCompany, about } can be replaced (tests).
 */
export async function researchCompanies(db, { log = () => {}, deps = {} } = {}) {
  const perDay = resolveBudget(db, 'research.per-day').value ?? Infinity;
  const ttlDays = resolveBudget(db, 'research.ttl-days').value ?? 30;
  const left = Math.max(0, perDay - researchedToday(db));
  if (!left) return { researched: 0, skipped: 'research.per-day reached' };
  const resolveWebsite = deps.resolveWebsite ?? (await import('./resolve-website.mjs')).resolveWebsite;
  const crawlCompany = deps.crawlCompany ?? (await import('./contacts.mjs')).crawlCompany;
  const about = deps.about ?? aboutFrom;
  const out = { researched: 0, websites: 0, abouts: 0, contacts: 0 };
  for (const c of researchQueue(db, { limit: left, ttlDays })) {
    let website = c.website;
    if (!website) {
      const r = await resolveWebsite(c.apply_url ?? c.job_url).catch(() => null);
      if (r?.website) {
        website = r.website;
        db.prepare('UPDATE companies SET website = ?, updated_at = ? WHERE id = ? AND website IS NULL').run(website, now(), c.id);
        out.websites++;
      }
    }
    if (website) {
      const text = await about(website);
      if (text && db.prepare('UPDATE companies SET description = COALESCE(description, ?), one_liner = COALESCE(one_liner, ?), updated_at = ? WHERE id = ?').run(text, text.slice(0, 160), now(), c.id).changes) out.abouts++;
      const found = await crawlCompany(db, c.id, { log: () => {} }).catch(() => null);
      out.contacts += found?.found?.length ?? 0;
    }
    db.prepare(`INSERT INTO company_research (company_id, researched_at) VALUES (?, ?)
      ON CONFLICT (company_id) DO UPDATE SET researched_at = excluded.researched_at`).run(c.id, now());
    out.researched++;
    log(`researched ${c.name}${website ? ` (${website})` : ''}`);
  }
  return out;
}
