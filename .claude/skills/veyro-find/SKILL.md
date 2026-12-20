---
name: veyro-find
description: "Find new roles for the user: fetch company career pages (public ATS APIs), public job feeds (Remotive, RemoteOK, Himalayas, HN Who is hiring, We Work Remotely) and YC, screen and score them against the profile for free, research the companies behind the best ones, triage each board's best new jobs on a cheap model, and fill the apply queue. Also captures a single pasted job URL or JD into the DB. Use when the user asks to scan, find jobs, refresh the queue, or see what's new."
---

# VEYRO find

Discovery is code. This skill runs it, reads the result, and handles the edges.

## Run

```bash
node bin/veyro.mjs find                       # every code source -> dedupe -> screen -> score -> research -> triage
node bin/veyro.mjs find --connector ats       # only company career pages
node bin/veyro.mjs find --connector remotive  # one public feed
node bin/veyro.mjs targeting                  # the roles, search terms and experience the fetch uses
node bin/veyro.mjs find --no-triage           # scan + free screen only (no model calls)
node bin/veyro.mjs triage --limit 100         # triage more of the screened backlog
node bin/veyro.mjs queue --limit 20           # what's ready to apply, best first
```

- The ATS scan reads `profile/portals.yml` (companies, title filter, age limit) and reuses the HTTP cache, so only new postings cost anything. The YC refresh reuses cached company pages and fetches new ones.
- The ATS scan also reads every company board VEYRO found from listings on other sources (data/portals.merged.yml); profile/portals.yml is never changed. Public feeds keep a cursor, so each fetch stores only what's new.
- Screening is free: titles against the profile's target roles (src/domain/targeting, profile/targeting.yml), the experience band, pay under the floor, pinned remote, sponsorship. Each job then gets a score out of 100 with reasons (Discover shows it).
- The same job on two boards is one job; a company ATS copy becomes the apply link.
- Research (code only, `research.per-day`, reused for `research.ttl-days`): the company's website, a one-line about, and its published addresses. It never sends anything.
- Triage costs about $0.009 per job on Haiku. Each board sends on its best and freshest new jobs, up to its `fetch.per-run` budget (20): change it with `veyro budgets set fetch.per-run <n> --board <id>`.
- Job boards (LinkedIn, Naukri, Cutshort, ...) are searched and applied to in one pass by `/veyro-apply` ("Scan & Apply"), so each job is read once. Only the list-only source (Google Jobs) is scanned here: see **Board scan** below.

## Board scan (list-only sources, Claude in Chrome)

For a source where nothing can be applied to in place (Google Jobs), started from the Boards page
("Scan") or `veyro agent start find '{"connector": "<board>"}'`. Job boards with in-platform apply don't use
this: their scan happens inside Apply's one pass. A scan never applies, claims, messages or connects.
Spend tokens the way `/veyro-apply` Step 2 does: filtered search URLs, cards read by a small script as
compact rows, keyword counts on the job page, the full JD only for likely fits.

1. Sign-in: open the board (its playbook: `connectors/<board>/flows/board.md`, LinkedIn `connectors/linkedin/flows/jobs.md`). Signed out →
   `veyro ask` (kind "action", "Sign in to <board>, then press Done").
2. Search the way the playbook says, with its experience-band filters, the keywords and places from `/veyro-apply`
   Step 2, newest first. Stop at ~60 candidate cards or when results run out.
3. For each card: if the card alone rules it out (title, years outside 2–3, location, comp), record it as
   `skip` with the reason. Otherwise screen the job page with a script (counts and flags, as in `/veyro-apply`
   Step 2.5), read the full JD only for likely fits, and judge it with `/veyro-apply` Step 1
   (archetypes, the 2–3 band, location and sponsorship, stack, skip lists, contract roles). Also run
   `veyro check --company ... --title ... --url ...`: a role already applied to, or in a company cooldown, is `skip`.
4. Record every card, one call per page of results, with the JD for the ones you opened:
   `node bin/veyro.mjs record listings '[{"connector": "<board>", "url", "company", "title", "location", "years",
   "salary", "status": "fit" | "maybe" | "skip", "reason": "<one line: why>", "apply_method": "in_platform" |
   "external", "jd_text": "<the JD>"}]'`
   - **fit** = you'd apply: a clear archetype match, in band, location OK, nothing blocking.
   - **maybe** = a real gap or an open question (missing stack piece, unclear sponsorship); say which.
   - **skip** = everything else, with the reason.
   External-apply roles are `fit` with `apply_method: "external"` when they qualify: the company-page pass applies to them.
5. Progress with `veyro log` after each page ("Cutshort: 20 read → 4 fit, 3 maybe, 13 skip").
6. Finish with `veyro run finish <run> ok '{"read": N, "fit": n, "maybe": n, "skip": n}'` and a 3-line report:
   the fits (company, role, why), the maybes (the open question), and the main skip reasons.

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
