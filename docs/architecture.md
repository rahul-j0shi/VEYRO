# Architecture

VEYRO keeps career-ops's engine (scanners, liveness, scoring, ATS checks, CV
renderer) and changes the three things that made it a drafting tool:

| career-ops | VEYRO |
|---|---|
| Human-in-the-loop: it never submits | It submits and sends, inside gates enforced in code |
| Files are canonical, SQLite is a derived index | SQLite is canonical; files are imported or exported |
| Any AI CLI, logic in `modes/*.md` | Claude Code + Claude in Chrome, logic in skills and connector playbooks |

## Layers

```
 you ──▶ UI (ui/, Next.js, 127.0.0.1)          reads data/veyro.db; every write is a CLI call
 you ──▶ Claude Code ──▶ skills (.claude/skills)   judgment and browser work
              │
              └──▶ veyro CLI (bin/veyro.mjs → src/cli)   every deterministic step
                     │
                     ├── src/kernel        plugins, services, effects (below)
                     ├── src/domain        applications (gates), outreach, screening, profile,
                     │                     resumes (matching), inbox, budgets
                     ├── src/libs          platform-signin, -mail, -agent, -llm, -engine, -doctor
                     ├── src/pipelines     find, research, triage, contacts, runs
                     ├── src/db            SQLite, migrations, backups
                     └── connectors/<id>   one plugin per source: descriptor + adapter + flows
                                              ├── code flows ─▶ HTTP / APIs / vendor/career-ops
                                              └── agent flows ▶ Claude in Chrome / Playwright
 profile/ ── read by every flow; written back only with answers the user gives
```

**Skills hold judgment, code holds rules.** A skill decides whether a role fits
and drives the browser. Anything deterministic is a CLI command the skill calls:
dedupe, budgets, cooldowns, recording, the queue, scoring, resume matching,
rendering. That split is why VEYRO spends far fewer tokens than career-ops did.

## The kernel: spatiotemporal composability

`src/kernel` is a small plugin runtime that follows the paradigm of *A
Programming Paradigm for Spatiotemporal Composability* (arXiv 2608.25512) and
the API shape of its implementation, Cordis:

- **Temporal composability**: everything a plugin does through its context is an
  *effect* recorded with its inverse: providing a service (`ctx.set`), listening
  to an event (`ctx.on`), loading a child plugin (`ctx.plugin`), anything passed
  to `ctx.effect`. Disposing the plugin's fiber runs the inverses newest first,
  so turning a connector off leaves nothing of it behind.
- **Spatial composability**: a plugin declares the services it needs
  (`inject`). Its fiber activates only while all of them exist and deactivates
  (reverting its effects) the moment one goes away. Gmail injects `mail`, which
  the `platform-mail` plugin provides only when credentials are set, so without
  them the Gmail connector is inactive and says why instead of failing mid-send.
- **Loader**: `Loader.reconcile()` takes the desired list (every connector, with
  its `enabled` flag and config from `veyro.config.yml`) and only touches what
  changed.
- **Config**: `schema()` validates plugin and user config and fills defaults.

The kernel is ~300 lines with no dependency. Its API mirrors Cordis's
(`ctx.plugin`, `inject`, `ctx.set` / `ctx.get`, `ctx.effect`, `ctx.on` /
`ctx.emit`, fibers), so moving to the `cordis` package later would replace
`src/kernel`, not the plugins.

At start-up `src/connectors/registry.mjs` boots one context per process: the
`config`, `budgets` and `signin` services, the `platform-mail` plugin, then every
connector through the loader. Pipelines and the CLI only ever see active
connectors.

## Connectors: descriptor + adapter

`src/connectors/define.mjs` is the contract. A connector folder holds:

| File | What it is |
|---|---|
| `descriptor.mjs` | data only: id, label, kind (`board`, `ats`, `directory`, `channel`), status (`stable`, `beta`), site (home, sign-in check, hosts, extra Chrome approvals), resume mode, flows, budgets, inject, config |
| `adapter.mjs` | the code flows (optional; most boards are playbook-only) |
| `flows/*.md` | playbooks for the flows Claude runs |
| `index.mjs` | `defineConnector({ descriptor, adapter, base: import.meta.url })` |
| `README.md` | what it does, sign-in, resume, limits |

Flows use one vocabulary:

| Flow | Produces | Examples |
|---|---|---|
| `research` | companies, people | YC directory and founders |
| `find` | listings | ATS API scan, YC jobs, board searches |
| `apply` | applications | Easy Apply, Naukri, a Greenhouse form |
| `people` | leads to contact | LinkedIn hiring posts |
| `draft` | unsent messages | Gmail drafts |
| `send` | outreach | Gmail, LinkedIn notes and DMs |

Everything that used to be a hardcoded list comes from descriptors: the boards
a run can use, which finds are code, the Chrome approvals a run asks for up
front, URL → connector routing (`site.hosts`) and board account limits (YC's 5
applications a week). Guide: `docs/connectors.md`.

## Storage

One SQLite file, `data/veyro.db`. Markdown is TEXT, PDFs and screenshots are
BLOBs (`documents`, `resume_variants`). Tables: `companies`, `people`,
`company_contacts`, `company_research`, `listings` (every posting ever seen,
deduped on URL), `screenings` (fit verdicts per stage), `applications` +
`application_events`, `outreach`, `documents`, `resume_variants`,
`board_resume_sync`, `open_questions`, `prompts`, `runs` + `run_events`,
`settings`. `src/db/schema.sql` is version 1 and frozen; changes are numbered
migrations in `src/db/migrations/`, applied on open (foreign keys off around
table rebuilds, checked before commit).

The DB is the only copy of the truth, so `veyro backup` snapshots it
(`VACUUM INTO data/backups/`, 14 kept) and every apply run takes one daily.

## Gates and budgets (why autonomous is safe enough)

The only way a flow produces an `Applied` row:

```
check (pre-screen) ─▶ fill the form ─▶ claim ─▶ click Submit ─▶ confirm
                                         │                         │
                         refused / wait ─┘        Applied + success text
                                                  + answers sent + screenshot
```

`claim` (`src/domain/applications/gates.mjs`) refuses when: the kill switch is on;
the URL already has a live application; the company had a similar title in 30
days or 2 applications in 14 days; or a budget is spent: this run's cap for the
board, the board's 24-hour or 7-day cap, the total across all boards. It asks
to wait when the board's minimum gap hasn't passed. A claim leaves the
application `Submitting`, so a crash between click and confirm can't cause a
second submit: the next run lists pending claims and verifies them first. Dry
runs fill everything but can't confirm `Applied`.

Outreach has the same shape (`src/domain/outreach`): 30-day no-repeat contact,
one referral ask per company per 30 days, and the channel's budgets: per day,
per hour (mail cadence), a minimum gap plus a stable per-message jitter, quiet
hours, and a cap on new drafts per day.

Every limit comes from one resolver (`src/domain/budgets`): a setting from the UI
or CLI, then `veyro.config.yml`, then the connector's own limit, then the global
value, then the system default. `veyro budgets` shows each value and where it
comes from. Details: `docs/configuration.md`.

## Resumes

Any number of variants in `profile/resume/*.md`, rendered once to HTML with the
CV template and to PDF with Chromium, ATS-checked with career-ops's `verify-ats`,
and stored in `resume_variants`. `src/domain/resumes/match.mjs` picks one per job
on four signals (required skills covered, keywords, role fit, company fit), with
reasons; an optional small-model tie-break settles close calls between the top
two. Nothing is regenerated per application.

## Runs

The UI starts runs. Each is a detached worker (`src/pipelines/agent-worker.mjs`).
Code runs (find, research) run a `veyro` command. Agent runs start the official,
unmodified Claude Code in the background:

```
claude -p <prompt> --output-format stream-json --verbose [--chrome]
       --append-system-prompt-file <rules> --mcp-config <veyro mcp>
       --permission-prompt-tool mcp__veyro__approve
       --allowedTools <the run's steps> --disallowedTools <credentials, claude auth>
       --max-turns N [--max-budget-usd X] [--resume <session>]
```

- `src/pipelines/run-stream.mjs` turns the stream into run events (steps, tool calls
  in words, retries, the result with cost and turns) and keeps the session id.
- `src/pipelines/veyro-mcp.mjs` is VEYRO's MCP server for the run (`approve`, `ask`,
  `log`). `approve` follows `src/domain/approvals`: Claude in Chrome once per run, any
  other unlisted step once per exact step, credentials and the system never, the kill
  switch denies all, and no answer in time is a no.
- Claude Code gets the user's own environment minus VEYRO's mail credentials; VEYRO
  adds no Claude credential. Its sign-in is whatever the user set up.
- Stop sends SIGINT (SIGTERM after 10 s); Pause stops after the current step and
  keeps the session; Resume continues it as a new run.
- `runs.launcher: terminal` keeps the older visible window, for machines where Claude
  in Chrome won't connect to a background session.

One browser run at a time.

## Data flow (a typical day)

1. Find: the ATS scan and YC refresh add new listings; zero-token prescore and
   triage mark them `fit` / `maybe` / `skip`.
2. Scan & Apply: boards are searched live in Chrome, ready fits are applied to,
   each submit through the gates. Email and DM asks become leads.
3. Reach out: leads become sent emails and LinkedIn notes, within the cadence.
4. Track: replies, interviews and outcomes update the applications.
5. The UI shows all of it from the DB; the Inbox shows what waits on the user.
