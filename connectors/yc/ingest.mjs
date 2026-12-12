// Load the YC page cache (profile/data/yc) into veyro.db. Safe to re-run:
// companies and listings are upserted, so a fresh scrape only adds what's new.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { upsertCompany, upsertListing, now, tx } from '../../core/db.mjs';
import { regionOf, parseYearsRange } from '../../core/listing-utils.mjs';

const YC_BASE = 'https://www.ycombinator.com';

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function ingestYc(db, ycDir, runId = null) {
  const companyDir = join(ycDir, 'company_pages');
  const jobDir = join(ycDir, 'job_pages');
  if (!existsSync(companyDir)) throw new Error(`no YC cache at ${companyDir}: run the YC research step first`);

  const stats = { companies: 0, founders: 0, listings: 0, newListings: 0, withJd: 0 };
  const files = readdirSync(companyDir).filter((f) => f.endsWith('.json'));

  tx(db, () => {
    const insPerson = db.prepare(`INSERT INTO people (company_id, name, title, role, linkedin, twitter, bio, source, extra_json, created_at)
      VALUES (?, ?, ?, 'founder', ?, ?, ?, 'yc', ?, ?)
      ON CONFLICT (company_id, name) DO UPDATE SET title = excluded.title, linkedin = excluded.linkedin,
        twitter = excluded.twitter, bio = excluded.bio`);

    for (const f of files) {
      const page = readJson(join(companyDir, f));
      const c = page?.company;
      if (!c?.name) continue;
      const postings = page.jobPostings ?? [];
      const companyId = upsertCompany(db, {
        name: c.name,
        source: 'yc',
        website: c.website || null,
        yc_id: c.id ? String(c.id) : null,
        yc_batch: c.batch || c.batch_name || null,
        yc_status: c.ycdc_status || null,
        yc_page: c.ycdc_url || `${YC_BASE}/companies/${c.slug}`,
        hiring: postings.length ? 1 : 0,
        team_size: Number(c.team_size) || null,
        location: c.location || null,
        country: c.country || null,
        one_liner: c.one_liner || null,
      });
      db.prepare(`UPDATE companies SET founded = COALESCE(?, founded), industries = COALESCE(?, industries),
          tags = COALESCE(?, tags), linkedin = COALESCE(?, linkedin), github = COALESCE(?, github),
          description = COALESCE(?, description) WHERE id = ?`)
        .run(Number(c.year_founded) || null, c.industry || null, c.tags ? String(c.tags) : null,
          c.linkedin_url || null, c.github_url || null, c.long_description || null, companyId);
      stats.companies++;

      for (const p of c.founders ?? []) {
        if (!p.full_name) continue;
        insPerson.run(companyId, p.full_name, p.title || null, p.linkedin_url || null, p.twitter_url || null,
          p.founder_bio || null, JSON.stringify({ yc_user_id: p.user_id, active: p.is_active, has_email: p.has_email }), now());
        stats.founders++;
      }

      for (const j of postings) {
        if (!j.url) continue;
        const detail = readJson(join(jobDir, `${j.id}.json`))?.job;
        const { isNew } = upsertListing(db, {
          connector: 'yc',
          external_id: String(j.id),
          url: YC_BASE + j.url,
          apply_url: j.applyUrl || null,
          company_name: c.name,
          company_source: 'yc',
          title: j.title,
          location: j.location || null,
          region: regionOf(j.location),
          employment_type: j.type || null,
          salary_text: j.salaryRange || null,
          min_years: parseYearsRange(j.minExperience).min,
          max_years: parseYearsRange(j.minExperience).max,
          visa_text: j.visa || null,
          apply_method: 'in_platform',
          jd_text: detail?.description || null,
          extra: { role: j.role, roleSpecificType: j.roleSpecificType, equity: j.equityRange, skills: detail?.skills },
        }, runId);
        stats.listings++;
        if (isNew) stats.newListings++;
        if (detail?.description) stats.withJd++;
      }
    }
  });
  return stats;
}
