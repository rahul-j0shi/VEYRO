// YC's newest postings, cheaply: the public /jobs pages (allowed by robots.txt) list recent
// jobs with their age. One request per page; a job page is fetched only for a job not seen
// before. This is what keeps YC "newest first" between full harvests, whose company cache
// never expires.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { upsertListing, tx } from '../../src/db/index.mjs';
import { regionOf, parseYearsRange, ageToDate } from '../../src/utils/listing.mjs';

const BASE = 'https://www.ycombinator.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) VEYRO personal job search';
const DELAY_MS = 2500;

// Pages for the target roles (engineering: backend, data, AI) and places (India, remote).
export const FRESH_PAGES = [
  'jobs',
  'jobs/role/software-engineer',
  'jobs/role/software-engineer/india',
  'jobs/role/software-engineer/remote',
  'jobs/role/software-engineer/backend',
  'jobs/role/software-engineer/full-stack',
  'jobs/role/software-engineer/machine-learning',
  'jobs/role/data-science',
  'jobs/location/india',
  'jobs/location/bangalore',
  'jobs/location/remote',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function pageProps(body) {
  const m = body.match(/data-page="([^"]+)"/);
  if (!m) return null;
  const json = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return JSON.parse(json).props ?? null;
}

async function fetchProps(path) {
  // 429 is YC's rate limit: back off (20 s, 40 s, 60 s) and try again before giving up.
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${BASE}/${path.replace(/^\//, '')}`, { headers: { 'User-Agent': UA } });
    if (r.status === 404) return null;
    if (r.status === 429 && attempt < 3) {
      await sleep(20_000 * (attempt + 1));
      continue;
    }
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return pageProps(await r.text());
  }
}

// A /jobs posting (+ its job page, when we have it) -> a listing row.
export function listingFrom(j, detail, at = new Date()) {
  const yrs = parseYearsRange(j.minExperience);
  return {
    connector: 'yc',
    external_id: String(j.id),
    url: BASE + j.url,
    apply_url: j.applyUrl || null,
    company_name: j.companyName,
    company_source: 'yc',
    title: j.title,
    location: j.location || null,
    region: regionOf(j.location),
    employment_type: j.type || null,
    salary_text: j.salaryRange || null,
    min_years: yrs.min,
    max_years: yrs.max,
    visa_text: j.visa || null,
    apply_method: 'in_platform',
    posted_at: ageToDate(j.createdAt, at),
    jd_text: detail?.job?.description || null,
    extra: { role: j.role, roleSpecificType: j.roleSpecificType, equity: j.equityRange, skills: j.skills, batch: j.companyBatchName, one_liner: j.companyOneLiner },
  };
}

export async function fetchFresh(db, ycDir, runId = null, { pages = FRESH_PAGES, log = console.error } = {}) {
  const jobDir = join(ycDir, 'job_pages');
  mkdirSync(jobDir, { recursive: true });
  const seen = new Map();
  for (const p of pages) {
    try {
      const props = await fetchProps(p);
      for (const j of props?.jobPostings ?? []) if (j?.id && j.url) seen.set(String(j.id), j);
      log(`yc fresh: ${p} -> ${props?.jobPostings?.length ?? 0} jobs`);
    } catch (e) {
      log(`yc fresh: ${p} failed (${e.message})`);
    }
    await sleep(DELAY_MS);
  }

  const stats = { pages: pages.length, jobs: seen.size, newListings: 0, jobPagesFetched: 0 };
  const now = new Date();
  for (const [id, j] of seen) {
    const file = join(jobDir, `${id}.json`);
    let detail = null;
    if (existsSync(file)) {
      try { detail = JSON.parse(readFileSync(file, 'utf8')); } catch { detail = null; }
    } else {
      try {
        detail = await fetchProps(j.url);
        writeFileSync(file, JSON.stringify(detail ?? {}));
        stats.jobPagesFetched++;
      } catch (e) {
        log(`yc fresh: job ${id} failed (${e.message})`);
      }
      await sleep(DELAY_MS);
    }
    j.__row = listingFrom(j, detail, now);
  }
  tx(db, () => {
    const setDates = db.prepare(`UPDATE listings SET posted_at = ?, extra_json = json_set(COALESCE(extra_json, '{}'), '$.company_last_active', ?)
      WHERE connector = 'yc' AND external_id = ?`);
    for (const [id, j] of seen) {
      const { isNew } = upsertListing(db, j.__row, runId);
      // a fresh reading of a job's age beats an older one
      setDates.run(j.__row.posted_at, ageToDate(j.lastActive, now), id);
      if (isNew) stats.newListings++;
    }
  });
  return stats;
}
