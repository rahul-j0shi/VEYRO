// Public job feeds (Himalayas, HN "Who is hiring", We Work Remotely, ...)
// read through the engine's provider modules (src/engine/providers), which do the parsing,
// pacing and SSRF guards. Each feed is its own connector (connectors/<feed>/), so it
// has its own switch, budgets and cursor.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { ENGINE_DIR } from '../platform-engine/index.mjs';
import { upsertListing, tx } from '../../db/index.mjs';
import { regionOf, yearsInText } from '../../utils/listing.mjs';
import { newSince } from '../../domain/fetch/cursors.mjs';

const providerCache = new Map();
async function provider(id) {
  if (!providerCache.has(id)) providerCache.set(id, (await import(pathToFileURL(join(ENGINE_DIR, 'providers', `${id}.mjs`)).href)).default);
  return providerCache.get(id);
}

async function httpCtx(extra = {}) {
  const { makeHttpCtx } = await import(pathToFileURL(join(ENGINE_DIR, 'providers', '_http.mjs')).href);
  return { ...makeHttpCtx({}), includeUndated: true, ...extra };
}

const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const salaryText = (s) => {
  if (!s || (s.min == null && s.max == null)) return null;
  const n = (v) => (v == null ? '' : Number(v).toLocaleString('en-US'));
  return `${n(s.min)}${s.max != null && s.max !== s.min ? `-${n(s.max)}` : ''} ${s.currency ?? ''}${s.period ? `/${s.period}` : ''}`.trim();
};

/** An engine Job -> a VEYRO listing row. */
export function toListing(connector, job) {
  const jd = job.description && job.description.length >= 200 ? job.description : null;
  // A full JD's years are read by the JD screen (domain/screening/jd.mjs), which knows a team size from a requirement.
  const yrs = yearsInText(`${job.title ?? ''}\n${jd ? '' : job.description ?? ''}`);
  const location = job.location || (job.locations ?? []).join('; ') || (job.workplaceType === 'remote' ? 'Remote' : '');
  return {
    connector,
    external_id: job.externalId ?? null,
    url: job.url,
    company_name: job.company || null,
    title: job.title,
    location,
    region: regionOf(location),
    work_mode: job.workplaceType ?? null,
    employment_type: job.employmentType ?? null,
    salary_text: salaryText(job.salary),
    min_years: yrs.min,
    max_years: yrs.max,
    visa_text: job.visaText ?? null,
    apply_method: 'external',
    posted_at: iso(job.postedAt),
    jd_text: jd,
  };
}

/**
 * Read one feed and store what's new since its last fetch.
 * @param {{ db, runId, connector: string, providerId: string, entry?: object, pages?: number, cursor?: { get, set }, fetchJobs?: Function }} o
 *   fetchJobs replaces the network call (tests).
 */
export async function fetchFeed({ db, runId, connector, providerId, entry = {}, pages = 5, cursor, fetchJobs, offline = false, log = () => {} }) {
  if (offline) return { read: 0, newListings: 0, seenBefore: 0 }; // feeds keep no local copy to re-read
  const since = cursor?.get();
  let jobs;
  if (fetchJobs) jobs = await fetchJobs();
  else {
    const p = await provider(providerId);
    const ctx = await httpCtx({ maxPages: pages, ...(since?.lastPostedAt ? { sinceMs: Date.parse(since.lastPostedAt) - 86_400_000 } : {}) });
    jobs = await p.fetch({ name: connector, provider: providerId, max_pages: pages, ...entry }, ctx);
  }
  jobs = (jobs ?? []).filter((j) => j?.title && j?.url);
  const fresh = newSince(jobs, since, { id: (j) => j.url, posted: (j) => iso(j.postedAt) });
  const stats = { read: jobs.length, newListings: 0, seenBefore: 0 };
  tx(db, () => {
    for (const j of fresh) {
      const r = upsertListing(db, toListing(connector, j), runId);
      if (r.isNew) stats.newListings++;
      else stats.seenBefore++;
    }
  });
  const newest = jobs.map((j) => iso(j.postedAt)).filter(Boolean).sort().pop() ?? since?.lastPostedAt ?? null;
  cursor?.set({ lastPostedAt: newest, lastSeenIds: jobs.slice(0, 200).map((j) => j.url) });
  log(`${connector}: ${stats.newListings} new of ${stats.read}`);
  return stats;
}

/** The adapter every feed connector uses: find = read the feed through its engine provider. */
export const feedAdapter = (providerId, entry = {}) => ({
  find: (input) => fetchFeed({ ...input, connector: input.connectorId, providerId, entry: typeof entry === 'function' ? entry(input.query) : entry }),
});
