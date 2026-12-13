// Pull everything YC publishes about a company into VEYRO, for outreach research:
// company (website, founders, description, news, launches) from ycombinator.com/companies/<slug>,
// and every open posting with its full description from the public job pages.
// Facts are copied as published; nothing is inferred here.
import { upsertCompany, upsertListing, now } from '../core/db.mjs';
import { regionOf, parseYearsRange } from '../core/listing-utils.mjs';

const BASE = 'https://www.ycombinator.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) VEYRO personal job search';

async function props(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const m = (await r.text()).match(/data-page="([^"]+)"/);
      if (!m) return null;
      const json = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return JSON.parse(json).props ?? null;
    } catch {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return null;
}

export async function harvestYc(db, slug) {
  const p = await props(`/companies/${slug}`);
  if (!p?.company) return { slug, error: 'no public YC company page' };
  const c = p.company;
  const yc_page = `${BASE}/companies/${slug}`;
  const known = db.prepare('SELECT id FROM companies WHERE yc_page = ?').get(yc_page);
  const id = known?.id ?? upsertCompany(db, { name: c.name, source: 'yc', website: c.website || null, yc_id: String(c.id), yc_batch: c.batch_name,
    yc_page, hiring: (p.jobPostings ?? []).length ? 1 : 0, team_size: c.team_size ?? null, location: c.location ?? null, country: c.country ?? null,
    one_liner: c.one_liner ?? null });
  const research = {
    founders: (c.founders ?? []).map((f) => ({ name: f.full_name, title: f.title, bio: (f.founder_bio || '').slice(0, 600) })),
    long_description: c.long_description || null,
    news: (p.newsItems ?? []).slice(0, 6).map((n) => ({ title: n.title, url: n.url, date: n.date ?? null })),
    launches: (p.launches ?? []).slice(0, 4).map((l) => ({ title: l.title, tagline: l.tagline ?? null, url: l.url ? new URL(l.url, BASE).href : null })),
    harvested_at: now(),
  };
  db.prepare(`UPDATE companies SET description = COALESCE(?, description), website = COALESCE(website, ?), github = COALESCE(github, ?),
      linkedin = COALESCE(linkedin, ?), extra_json = json_set(COALESCE(extra_json, '{}'), '$.yc', json(?)), updated_at = ? WHERE id = ?`)
    .run(c.long_description || null, c.website || null, c.github_url || null, c.linkedin_url || null, JSON.stringify(research), now(), id);

  const jobs = [];
  for (const j0 of p.jobPostings ?? []) {
    const page = j0.url ? await props(new URL(j0.url, BASE).pathname) : null;
    const j = page?.job ?? j0;
    const url = new URL(j.url || j0.url, BASE).href;
    const yrs = parseYearsRange(j.minExperience);
    const { id: listingId } = upsertListing(db, {
      connector: 'yc', external_id: String(j.id), url, apply_url: j.applyUrl || null, company_name: c.name, company_source: 'yc',
      title: j.title, location: j.location || null, region: regionOf(j.location), employment_type: j.type || null,
      salary_text: j.salaryRange || null, min_years: yrs.min, max_years: yrs.max, visa_text: j.visa || null,
      apply_method: 'in_platform', jd_text: j.description || null,
      extra: { hiring_manager: j.hiringManager ?? null, skills: j.skills ?? null, equity: j.equityRange ?? null },
    });
    db.prepare('UPDATE listings SET company_id = COALESCE(company_id, ?) WHERE id = ?').run(id, listingId);
    jobs.push({ listing_id: listingId, title: j.title, url, location: j.location || null, visa: j.visa || null,
      salary: j.salaryRange || null, years: j.minExperience || null, jd_chars: (j.description || '').length });
  }
  return { slug, id, name: c.name, website: c.website || null, founders: research.founders.length, jobs };
}
