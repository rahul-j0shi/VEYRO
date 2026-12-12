# Codebase structure

```
bin/veyro.mjs              CLI (run with no arguments for the full list)
core/                      shared foundation, no source-specific code
  schema.sql               every table (records + artifacts as TEXT/BLOB)
  db.mjs                   open/migrate, upserts, documents, runs
  connector.mjs            the adapter contract: defineConnector(), agent()
  registry.mjs             loads connectors/*/connector.mjs
  profile.mjs              reads profile/me.yml, computes experience
  listing-utils.mjs        region, min-years, URL -> connector
  tracker.mjs              cooldown check, record application/outreach/question, queue, set-status
  gates.mjs                claim/confirm for submits, caps, pacing, kill switch, dry run, backups
  outreach.mjs             lead -> draft -> claim -> sent; outreach caps, follow-ups, replies
  screen.mjs               zero-token prefilter of new listings
  migrations/              numbered schema changes (schema.sql is version 1, frozen)
  paths.mjs                repo / profile / engine / exports paths
connectors/<id>/           one folder per source; connector.mjs is the adapter
  yc/                      YC directory, founders, Work at a Startup (py/ = harvest scripts)
  ats/                     company career pages: Greenhouse, Lever, Ashby, Workable, Workday, ...
  linkedin/ naukri/ indeed/ hirist/ hackajob/ instahyre/ cutshort/ wellfound/ shine/ nextraise/
  foundit/ glassdoor/ uplers/ arc/ google-jobs/   (newer, untested playbooks)
                           signed-in job boards, driven by Claude in Chrome
  gmail/                   reach-out channel: drafts and sends with the resume attached
pipelines/                 run.mjs (code steps across connectors), triage.mjs (lean Haiku triage)
resume/                    parse.mjs (md -> payload), build.mjs (HTML, PDF, ATS score -> DB), pick.mjs (variant per JD)
.claude/skills/            the flows, as Claude Code skills
  veyro-apply/             SKILL.md + boards/<id>.md (one playbook per board)
  veyro-reachout/          SKILL.md + linkedin.md
  veyro-find/ veyro-research/ veyro-resume/ veyro-evaluate/ veyro-interview/ veyro-track/
.mcp.json                  Playwright MCP (company ATS forms)
scripts/                   one-off jobs (import-career-ops.mjs)
ui/                        web UI (Next.js + shadcn, orange/black), port 4317
tests/                     node --test
docs/                      architecture.md, spec.md, this file
CLAUDE.md                  rules every flow follows
profile.example/           the shape of profile/
vendor/career-ops/         upstream engine, kept unmodified (see below)

profile/  data/  exports/  gitignored: personal data, veyro.db, exported PDFs
```

## vendor/career-ops

An unmodified copy of career-ops's engine. Its scripts find each other and their
templates by relative path, so they stay in upstream's flat layout; VEYRO code
reaches them through wrappers in the folders above. The engine reads its data
from `profile/` via the `.career-ops-data` marker.

What's in it, by job:

| Job | Scripts |
|---|---|
| Find: ATS scanning | `scan`, `scan-ats-full`, `providers/*` (Greenhouse, Lever, Ashby, Workable, Workday, SmartRecruiters, Recruitee, BambooHR, ...), `discover-ats`, `discover-new-companies`, `branded-successfactors`, `employers/` (career-site database), `seeds/` (VC portfolios), `scan-hn`, `scan-seek`, `scan-topdev`, `scan-dayforce`, `scan-interamt`, `himalayas-posting` |
| Find: portal health | `verify-portals`, `audit-portals`, `validate-portals`, `dead-boards`, `empty-boards`, `employers-gap` |
| Find: JD capture | `fetch-jd`, `browser-extract`, `capture-jd`, `jd-capture`, `capture-server`, `read-known-jd`, `archive-posting`, `check-jd-archive` |
| Liveness / legitimacy | `check-liveness`, `liveness-core`, `liveness-api`, `liveness-browser`, `confirm-at-employer`, `posting-guard`, `robots-check`, `close-stale`, `closing-soon` |
| Dedupe | `url-key`, `listing-fingerprint`, `fingerprint-core`, `detect-reposts`, `precheck-duplicate`, `jd-similarity`, `dedup-tracker` |
| Scoring (zero-token) | `prescore`, `keyword-match`, `jd-skill-gap`, `jd-years`, `role-matcher`, `title-keywords`, `skill-extract`, `classify-tier`, `role-clarity`, `sponsor-check`, `salary-gap`, `company-funded`, `company-history`, `rank-pipeline`, `skip-blockers` |
| Scoring (LLM) | `gemini-eval`, `batch-evaluate-gemini`, `openai-eval`, `ollama-eval`, `openrouter-runner`, `evaluation-cache`, `calibrate`, `reeval-candidates` |
| Resume / CV | `build-cv-html`, `generate-pdf`, `cv-templates`, `cv-sections-core`, `cv-experience-order`, `cv-title-check`, `cv-voice`, `cv-sync-check`, `build-cv-latex`, `generate-latex`, `templates/`, `fonts/` |
| ATS checks | `verify-ats`, `ats-payload`, `ats-vendor`, `verify-cv-structure`, `verify-cv-facts`, `upskill` |
| Apply | `apply-scope`, `prepare-application`, `application-answers`, `application-artifacts`, `attach-pdf`, `mark-pdf-ready` |
| Cover letters / tailoring | `generate-cover-letter`, `openai-tailor`, `batch-tailor` |
| LinkedIn | `linkedin-import`, `linkedin-join`, `linkedin-watch`, `invite-match` |
| Contacts / outreach | `contacts`, `contact-extract`, `contact-lookup`, `reply-watch`, `reply-matcher`, `paste-reply`, `followup-cadence`, `followup-seed` |
| Interviews / offers | `interview-jd-terms`, `panelist-roles`, `ics-interview`, `plan-ics`, `match-star`, `story-provenance-check`, `negotiation-roi`, `outcome`, `assessment-log` |
| Tracker (superseded by veyro.db) | `tracker*`, `merge-tracker`, `set-status`, `add-entry`, `import-tracker`, `normalize-statuses`, `verify-pipeline`, `reconcile-pipeline` |
| Analytics | `stats`, `analyze-patterns`, `funnel-*`, `rejection-latency`, `discard-analytics`, `weekly-digest`, `process-quality` |
| Prompts | `modes/` (English only: evaluation, pdf, triage, apply, scan, ...) |
| Plumbing | `path-resolver`, `lib/`, `utils/`, `scripts/`, `doctor`, `backup`, `pii-workspace`, `privacy-status` |
