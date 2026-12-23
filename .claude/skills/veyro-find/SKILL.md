---
name: veyro-find
description: "Find new roles for the user: fetch company career pages (public ATS APIs), public job feeds (Himalayas, HN Who is hiring, We Work Remotely) and YC, screen and score them against the profile for free, research the companies behind the best ones, triage each board's best new jobs on a cheap model, and fill the apply queue. Also captures a single pasted job URL or JD into the DB. Use when the user asks to scan, find jobs, refresh the queue, or see what's new."
---

# VEYRO find

Discovery is code. This skill runs it, reads the result, and handles the edges.

## Run

```bash
node bin/veyro.mjs find                       # every code source -> dedupe -> screen -> score -> research -> triage
node bin/veyro.mjs find --connector ats       # only company career pages
node bin/veyro.mjs find --connector himalayas # one public feed
node bin/veyro.mjs targeting                  # the roles, search terms and experience the fetch uses
node bin/veyro.mjs find --no-triage           # scan + free screen only (no model calls)
node bin/veyro.mjs screen                     # redo every free check on what's on file (after a profile change)
node bin/veyro.mjs triage --limit 100         # triage more of the screened backlog
node bin/veyro.mjs queue --limit 20           # what's ready to apply, newest first
```

- The ATS scan reads `profile/portals.yml` (companies, title filter, age limit) and reuses the HTTP cache, so only new postings cost anything. The YC refresh reuses cached company pages and fetches new ones.
- The ATS scan also reads every company board VEYRO found from listings on other sources (data/portals.merged.yml); profile/portals.yml is never changed. Public feeds keep a cursor, so each fetch stores only what's new.
- Screening is free: titles against the profile's target roles (src/domain/targeting, profile/targeting.yml), the experience band (also from years a JD states plainly), pay under the floor, pinned remote, and JDs that refuse sponsorship or require citizenship. Each job then gets a score out of 100 with reasons (Discover shows it).
- The same job on two boards is one job; a company ATS copy becomes the apply link.
- Research (code only, `research.per-day`, reused for `research.ttl-days`): the company's website, a one-line about, and its published addresses. It never sends anything.
- Triage costs about $0.0014 per job on Haiku 5.5, and only for jobs the free screen leaves. A page that can't be read is tried three times, days apart. Each board sends on its best and freshest new jobs, up to its `fetch.per-run` budget (20): change it with `veyro budgets set fetch.per-run <n> --board <id>`.
- Job boards (LinkedIn, Naukri, Cutshort, ...) are searched and applied to in one pass by `/veyro-apply` ("Scan & Apply"), so each job is read once. Only the list-only source (Google Jobs) is scanned here: see **Board scan** below.

## Board scan (list-only sources, Claude in Chrome)

For a source where nothing can be applied to in place (Google Jobs), started from the Boards page ("Scan") or
`veyro agent start find '{"connector": "<board>"}'`. Boards you can apply on are scanned inside Apply's one pass
instead. A scan never applies, claims, messages or connects.

1. **Sign-in**: open the board. Signed out → `login set <board> out`, ask the user to sign in (kind `action`), wait.
2. **Search** as the playbook says, with the roles, search terms and band from the brief (`veyro targeting` in chat),
   newest first. Stop at about 60 cards, or when results run out.
3. **Screen the cards in code**: one line per card, `<job url> | <title> | <company> | <years · pay · place · age>`, to
   `node bin/veyro.mjs cards <board> -` on stdin. It stores them all, drops what the profile rules out, and prints the ones
   worth opening. Chain browser steps with `browser_batch` and read text with scripts, not screenshots.
4. **Open those**, read the JD, and record a verdict by **What fits** in `.claude/skills/veyro-apply/SKILL.md`, several in one call:
   `node bin/veyro.mjs record listings '[{"connector", "url", "status": "fit" | "maybe" | "skip", "reason": "<one line>", "apply_method": "in_platform" | "external", "jd_text": "<fits only>"}]'`.
   `maybe` = one open question; say which.
5. `node bin/veyro.mjs run finish <run> ok '{"read": N, "fit": n, "maybe": n, "skip": n}'`, then three lines: the fits (company, role,
   why), the maybes, the main skip reasons.

## A single job (pasted URL or JD)

1. Liveness: `node src/engine/check-liveness.mjs <url>`. A LinkedIn URL gets one browser attempt (CLAUDE.md); an aggregator listing gets confirmed on the employer's own page and stored under the employer URL.
2. Record it: `node bin/veyro.mjs record application '{"company", "role", "url", "connector", "status": "Evaluated", "jd_text": "<JD>", "notes": "captured"}'`, or for a quick fit read go straight to `/veyro-evaluate`.

## Widening the search

When the queue runs thin, suggest (don't silently change) edits to `profile/portals.yml`:
- companies to add (`node src/engine/discover-new-companies.mjs --help` lists employers already seen in scans; `node src/engine/discover-ats.mjs <company>` finds a board and only previews without `--write`)
- adjacent titles (`node bin/veyro.mjs targeting --title "..."` shows how one is judged), and the sponsorship search queries for abroad roles
- board health: `node src/engine/verify-portals.mjs`

## Report

New listings per source, screened keep / stretch / drop, triage pass / marginal / fail, the top 10 of the queue (company, role, region, score), and anything that failed (a board down, a usage limit).
