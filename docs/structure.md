# Codebase structure

```
bin/veyro.mjs                 the CLI entry (starts src/cli); skills and the UI call it
src/
  kernel/                     Cordis-style plugin runtime: context, fiber, loader, schema
  config/                     paths, veyro.config.yml loading and validation
  db/                         open + migrate, upserts, documents, runs, settings, backups
    schema.sql                version 1, frozen
    migrations/               NNN-*.sql, applied in order on open
  domain/                     business rules
    applications/             gates (claim / confirm), tracker (check, record, queue, status)
    outreach/                 lead -> draft -> claim -> sent; cold-email rendering
    screening/                zero-token prefilter, experience band, per-board preferences
    profile/                  me.yml load, schema (sections, labels), write-back
    resumes/                  parse, build (HTML, PDF, ATS score), match (variant per job)
    inbox/                    run events and prompts (a run waiting on the user)
    budgets/                  every limit, with system defaults and its source
  libs/
    platform-signin/          sign-in state per board, the sign-in check prompt
    platform-mail/            Gmail SMTP/IMAP, credentials from .env, the "mail" service
    platform-agent/           Claude Code terminal windows for browser runs, model ids
    platform-llm/             lean one-shot `claude -p` calls (triage, resume tie-break)
    platform-engine/          running vendor/career-ops scripts
    platform-doctor/          pre-flight checks with fixes
  utils/                      args, text, time, hash, listing parsing
  connectors/                 the contract (define.mjs) and the registry (kernel boot)
  pipelines/                  find / research, triage, contacts, verify-email, YC harvest, runs
  cli/
    index.mjs                 merges the command groups and dispatches
    commands/<group>.mjs      profile, records, apply, outreach, resume, pipelines, runs
connectors/<id>/              descriptor.mjs, adapter.mjs?, flows/*.md, index.mjs, README.md
  _template/                  copy this to start a connector (never loaded)
.claude/skills/veyro-*/       flows that span connectors: apply, find, reachout, resume, ...
ui/                           Next.js + Tailwind, 127.0.0.1:4317, reads the DB, writes through the CLI
tests/                        node --test (unit), tests/e2e (against your own data, read-only)
docs/                         architecture, configuration, connectors, structure, spec
profile.example/              the shape of profile/ (a template: essentials are ASK)
veyro.config.example.yml      the shape of veyro.config.yml
vendor/career-ops/            upstream engine, kept unmodified (see below)

profile/  data/  exports/  veyro.config.yml  .env     gitignored: yours alone
```

## Naming

- Files and folders: kebab-case. A folder's public API is its `index.mjs`.
- Functions `verbNoun` (`claimOutreach`, `resolveBudget`); predicates `isX`; constants `UPPER_SNAKE`.
- Connector ids and flow names: kebab-case. Budget keys: dotted (`applications.per-day`).
- Wrappers around a platform or the machine: `src/libs/platform-<thing>`. Pure helpers: `src/utils/<topic>.mjs`.
- DB tables and columns: snake_case.

## vendor/career-ops

An unmodified copy of career-ops's engine. Its scripts find each other and their
templates by relative path, so they stay in upstream's flat layout; VEYRO reaches
them through `src/libs/platform-engine`. The engine reads its data from
`profile/` via the `.career-ops-data` marker.

| Job | Scripts |
|---|---|
| Find: ATS scanning | `scan`, `scan-ats-full`, `providers/*` (Greenhouse, Lever, Ashby, Workable, Workday, SmartRecruiters, Recruitee, BambooHR, ...), `discover-ats`, `discover-new-companies`, `branded-successfactors`, `employers/` (career-site database), `seeds/` (VC portfolios) |
| Find: JD capture | `fetch-jd`, `browser-extract`, `capture-jd`, `archive-posting` |
| Liveness / legitimacy | `check-liveness`, `confirm-at-employer`, `posting-guard`, `robots-check`, `close-stale` |
| Dedupe | `url-key`, `listing-fingerprint`, `detect-reposts`, `jd-similarity` |
| Scoring (zero-token) | `prescore`, `keyword-match`, `jd-skill-gap`, `jd-years`, `role-matcher`, `classify-tier`, `sponsor-check`, `salary-gap` |
| Resume / CV | `build-cv-html`, `generate-pdf`, `cv-templates`, `templates/`, `fonts/` |
| ATS checks | `verify-ats`, `ats-payload`, `verify-cv-structure`, `verify-cv-facts` |
| Interviews / offers | `interview-jd-terms`, `panelist-roles`, `ics-interview`, `negotiation-roi` |
| Prompts | `modes/` (evaluation, triage, interview, offer, reply-watch, ...) |
