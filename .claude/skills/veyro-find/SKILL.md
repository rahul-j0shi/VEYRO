---
name: veyro-find
description: "Find new roles for Rahul: scan company career pages (public ATS APIs) and YC, screen them for free, triage survivors on a cheap model, and fill the apply queue. Also captures a single pasted job URL or JD into the DB. Use when Rahul asks to scan, find jobs, refresh the queue, or see what's new."
---

# VEYRO find

Discovery is code. This skill runs it, reads the result, and handles the edges.

## Run

```bash
node bin/veyro.mjs find                       # ATS scan + YC refresh -> screen -> triage (50, Haiku)
node bin/veyro.mjs find --connector ats       # only company career pages
node bin/veyro.mjs find --no-triage           # scan + free screen only (no model calls)
node bin/veyro.mjs triage --limit 100         # triage more of the screened backlog
node bin/veyro.mjs queue --limit 20           # what's ready to apply, best first
```

- The ATS scan reads `profile/portals.yml` (companies, title filter, age limit) and reuses the HTTP cache, so only new postings cost anything. The YC refresh reuses cached company pages and fetches new ones.
- Screening is free (titles, 5+ years, pay under the floor, pinned remote, sponsorship). Triage costs about $0.009 per job on Haiku: keep `--triage-limit` in proportion to what Rahul will actually apply to.
- Job boards (LinkedIn, Naukri, Instahyre, ...) are searched live inside `/veyro-apply`, not here.

## A single job (pasted URL or JD)

1. Liveness: `node vendor/career-ops/check-liveness.mjs <url>`. A LinkedIn URL gets one browser attempt (CLAUDE.md); an aggregator listing gets confirmed on the employer's own page and stored under the employer URL.
2. Record it: `node bin/veyro.mjs record application '{"company", "role", "url", "connector", "status": "Evaluated", "jd_text": "<JD>", "notes": "captured"}'`, or for a quick fit read go straight to `/veyro-evaluate`.

## Widening the search

When the queue runs thin, suggest (don't silently change) edits to `profile/portals.yml`:
- companies to add (career-ops's `employers/` database and `seeds/` VC portfolios: `node vendor/career-ops/discover-new-companies.mjs`, `node vendor/career-ops/discover-ats.mjs <company>`)
- adjacent titles (`node vendor/career-ops/title-keywords.mjs`), and the sponsorship search queries for abroad roles
- board health: `node vendor/career-ops/verify-portals.mjs`, `node vendor/career-ops/dead-boards.mjs`

## Report

New listings per source, screened keep / stretch / drop, triage pass / marginal / fail, the top 10 of the queue (company, role, region, score), and anything that failed (a board down, a usage limit).
