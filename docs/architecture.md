# Architecture

VEYRO keeps career-ops's engine (scanners, liveness, scoring, ATS checks, CV
renderer) and changes the three things that made it a drafting tool:

| career-ops | VEYRO |
|---|---|
| Human-in-the-loop: it never submits | It submits and sends, inside gates enforced in code |
| Files are canonical, SQLite is a derived index | SQLite is canonical; files are imported or exported |
| Any AI CLI, logic in `modes/*.md` | Claude Code + Claude in Chrome, logic in skills |

## Layers

```
 Rahul ──▶ Claude Code ──▶ skills (.claude/skills/*)          the flows: judgment, browser work
                              │
                              ├──▶ veyro CLI (bin/veyro.mjs)   bookkeeping, gates, queue
                              │        └──▶ core/  (db, gates, tracker, connector contract)
                              │
                              ├──▶ connectors/<id>             one adapter per source
                              │        ├── code steps ──▶ vendor/career-ops (scan, providers, liveness)
                              │        └── agent steps ─▶ Claude in Chrome (signed-in boards)
                              │                          Playwright MCP (company ATS forms)
                              │
                              └──▶ data/veyro.db ◀──── ui/ (reads and shows)
 profile/  ── read by every flow; written back only with answers Rahul gives
```

**Skills hold judgment, code holds rules.** A skill decides whether a role fits
and drives the browser. Anything deterministic is a CLI command the skill calls:
dedupe, cooldowns, caps, recording, the queue, scoring, rendering. That split
is why VEYRO spends far fewer tokens than career-ops did.

## Connectors (the adapter pattern)

`core/connector.mjs` defines the contract. A connector implements any of four
steps, each either a function or `agent({ playbook, actor })`:

| Step | Produces | Examples |
|---|---|---|
| `research` | companies, people | YC directory and founders |
| `find` | listings | ATS API scan, YC jobs, board searches |
| `apply` | applications | Easy Apply, Naukri chatbot, Greenhouse form |
| `reachout` | outreach | Gmail, LinkedIn notes |

`resumeMode` says how a resume reaches the employer: `profile` (boards use the
resume already on Rahul's profile), `per-application` (an ATS form upload),
`attachment` (email), `none`.

Pipelines never import a source; they ask the registry (`core/registry.mjs`)
for connectors that implement a step.

## Storage

One SQLite file, `data/veyro.db`. Markdown is TEXT, PDFs and screenshots are
BLOBs (`documents`, `resume_variants`). Tables: `companies`, `people`,
`listings` (every posting ever seen, deduped on URL), `screenings` (fit
verdicts per stage), `applications` + `application_events`, `outreach`,
`documents`, `resume_variants`, `board_resume_sync`, `open_questions`, `runs`,
`settings`. `core/schema.sql` is version 1 and frozen; changes are numbered
migrations in `core/migrations/`, applied on open (foreign keys off around
table rebuilds, checked before commit).

The DB is the only copy of the truth, so `veyro backup` snapshots it
(`VACUUM INTO data/backups/`, 14 kept) and every apply run takes one daily.

The vendored engine still writes its own working files under `profile/data/`
(scan history, pipeline, HTTP cache); the connectors import them after each run.

## Gates (why autonomous is safe enough)

The only way a flow produces an `Applied` row:

```
check (pre-screen) ─▶ fill the form ─▶ claim ─▶ click Submit ─▶ confirm
                                         │                         │
                         refused / wait ─┘        Applied + success text
                                                  + answers sent + screenshot
```

`claim` (`core/gates.mjs`) refuses when: the kill switch is on (`veyro stop`);
the URL already has a live application; the company had a similar title in 30
days or 2 applications in 14 days; this run's cap for the board is reached; the
board's 24-hour cap is reached. It asks to wait when the board's minimum gap
between submits hasn't passed. A claim leaves the application `Submitting`, so
a crash between click and confirm can't cause a second submit: the next run
lists pending claims and verifies them on the board first. Dry runs fill
everything but can't confirm `Applied`. `record application` refuses `Applied`
unless Rahul applied by hand.

Settings: `veyro set cap_per_day 30`, `veyro set cap_per_day:linkedin 15`,
`veyro set min_gap_seconds 20`.

## Resumes

Two fixed variants (`data-ai`, `backend`) in Markdown, rendered once to HTML
with the CV template and to PDF with Chromium, ATS-checked with career-ops's
`verify-ats`, and stored in `resume_variants`. A keyword picker chooses the
variant per JD. Nothing is regenerated per application.

## Reach-out

Separate from apply. Leads (hiring-post emails, DM asks, founders, referral
targets) are `outreach` rows with status `needs_you`; `/veyro-reachout` writes
the message from the templates and sends it through a channel connector:
Gmail over SMTP/IMAP with an app password (the PDF attached from the DB), or
LinkedIn notes through Claude in Chrome.

## Data flow (a typical day)

1. `/veyro-find`: the ATS scan and YC refresh add new listings; zero-token
   prescore and triage mark them `fit` / `maybe` / `skip`.
2. `/veyro-apply`: boards are searched live in Chrome, queued fits are applied
   to, each submit through the gates. Email and DM asks become leads.
3. `/veyro-reachout`: leads become sent emails and LinkedIn notes.
4. `/veyro-track`: replies, interviews and outcomes update the applications.
5. The UI shows all of it from the DB.
