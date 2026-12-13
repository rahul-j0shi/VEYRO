// For a YC company and a Work at a Startup job title: find the public job page on
// ycombinator.com, store its description as a listing, and record the role on company_research.
// Eligibility (location, visa) is copied from the posting as written, never inferred.
import { upsertListing, now } from '../core/db.mjs';
import { regionOf, parseYearsRange } from '../core/listing-utils.mjs';

const BASE = 'https://www.ycombinator.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) VEYRO personal job search';

async function props(path) {
  const r = await fetch(BASE + path, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return null;
  const m = (await r.text()).match(/data-page="([^"]+)"/);
  if (!m) return null;
  const json = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return JSON.parse(json).props ?? null;
}

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function ycJob(slug, title) {
  const list = await props(`/companies/${slug}/jobs`);
  const posts = list?.jobPostings ?? list?.company?.jobPostings ?? [];
  const want = norm(title);
  const hit = posts.find((p) => norm(p.title) === want) ?? posts.find((p) => norm(p.title).includes(want) || want.includes(norm(p.title)));
  if (!hit) return { slug, title, error: `no public posting titled "${title}" (${posts.length} postings)` };
  const page = await props(new URL(hit.url, BASE).pathname);
  return { slug, posting: page?.job ?? hit, company: page?.company ?? null };
}

export async function recordYcRole(db, companyId, slug, title) {
  const r = await ycJob(slug, title);
  if (r.error) return r;
  const j = r.posting;
  const url = new URL(j.url, BASE).href;
  const yrs = parseYearsRange(j.minExperience);
  upsertListing(db, {
    connector: 'yc', external_id: String(j.id), url, apply_url: j.applyUrl || null, company_name: j.companyName,
    company_source: 'yc', title: j.title, location: j.location || null, region: regionOf(j.location),
    employment_type: j.type || null, salary_text: j.salaryRange || null, min_years: yrs.min, max_years: yrs.max,
    visa_text: j.visa || null, apply_method: 'in_platform', jd_text: j.description || null,
    extra: { hiring_manager: j.hiringManager ?? null, skills: j.skills ?? null, equity: j.equityRange ?? null },
  });
  db.prepare(`UPDATE listings SET jd_text = ? WHERE url = ? AND (jd_text IS NULL OR jd_text = '')`).run(j.description || null, url);
  const eligibility = [j.location, j.visa].filter(Boolean).join(' · ');
  db.prepare(`INSERT INTO company_research (company_id, target_role, target_url, eligibility) VALUES (?,?,?,?)
    ON CONFLICT (company_id) DO UPDATE SET target_role = excluded.target_role, target_url = excluded.target_url, eligibility = excluded.eligibility`)
    .run(companyId, j.title, url, eligibility);
  return { slug, title: j.title, url, eligibility, salary: j.salaryRange, years: j.minExperience, hiring_manager: j.hiringManager ?? null,
    jd_chars: (j.description || '').length, at: now() };
}
