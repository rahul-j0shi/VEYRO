# VEYRO

A local job-search engine you run on your own machine. It researches companies,
finds openings that fit your profile, **applies** for you, and **sends** outreach,
all inside limits enforced in code. Every record and every generated file lives
in one SQLite file on your disk. Nothing is hosted.

[![CI](https://github.com/rahul-j0shi/VEYRO/actions/workflows/ci.yml/badge.svg)](https://github.com/rahul-j0shi/VEYRO/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22.13+](https://img.shields.io/badge/node-22.13%2B-339933)

VEYRO builds on [career-ops](https://github.com/career-ops-hq/career-ops) (MIT):
its scanners, scoring, ATS checks and CV renderer are vendored unmodified under
`vendor/career-ops/`. VEYRO is an independent project, not affiliated with or
endorsed by career-ops.

> **It acts in your name.** VEYRO submits real applications and sends real email
> from your account. Start with dry runs, keep the default budgets until you trust
> it, and know where the kill switch is (`veyro stop`, or **Stop everything** in the UI).

## What it does

- **Find:** scans company career pages (Greenhouse, Lever, Ashby and more), the YC
  directory and job boards, screens every listing against your profile for free,
  and triages the borderline ones with a small model.
- **Apply:** fills and submits applications on the boards you're signed in to, or
  on company ATS forms, using whichever of your resumes fits each job best.
- **Reach out:** finds the right people at a company, drafts cold emails and
  LinkedIn notes, sends them at a safe pace, and follows up.
- **Track:** one tracker for applications, replies, interviews and outcomes, with a
  local web UI.

## How it's built

```
bin/veyro.mjs          CLI entry
src/
  kernel/              Cordis-style plugin runtime: contexts, services, effects, fibers
  connectors/          the registry that loads every connector as a plugin
  domain/              applications, outreach, screening, budgets, resumes, profile, inbox
  pipelines/           find, research, ingest, run (multi-step flows)
  libs/platform-*/     mail, llm, agent, engine, signin, doctor
  utils/               small pure helpers
  db/                  schema, migrations, settings, backup
  cli/                 command groups
connectors/<id>/       one folder per board or channel: descriptor, adapter, flows/*.md
profile.example/       the shape of a profile (your own, profile/, is gitignored)
.claude/skills/        the Claude Code flows: /veyro-find, /veyro-apply, /veyro-reachout, ...
ui/                    Next.js dashboard on 127.0.0.1
vendor/career-ops/     the vendored engine
```

More detail: [architecture](docs/architecture.md), [folder structure](docs/structure.md),
[connectors](docs/connectors.md), [configuration](docs/configuration.md), [spec](docs/spec.md).

**Connectors.** Each board or channel is a folder with a **descriptor** (what it
is: kind, URLs, channels, default budgets, status) and an optional **adapter**
(code for the flows that can run without a browser). A connector has some of
these flows: `research`, `find`, `apply`, `people`, `draft`, `send`. A flow is
either code in the adapter or a playbook (`flows/<flow>.md`) that Claude runs in
your signed-in Chrome or in Playwright. To add a board, copy `connectors/_template/`.

**The kernel.** VEYRO's runtime follows the Cordis model of spatiotemporal
composability. Every plugin (each connector, the mail service) runs in its own
context, and everything it registers (a service, a listener, a budget default) is
an *effect* with an inverse, so unloading a plugin cleanly undoes it. A plugin can
`inject` the services it needs and is active only while they exist: the Gmail
channel stays inactive until you add credentials, then turns on by itself.

**Gates and budgets.** No submit or send happens without a `claim` first. A claim
checks the kill switch, budgets, company cooldowns, no repeat contact within 30
days, pacing and dry-run mode. Every limit is a budget with a system default that
you can change globally, per board or per channel:

| Budget | System default |
|---|---|
| Applications per day, all boards together | 60 |
| Applications per day, per board | 30 |
| Applications per run, per board | 10 |
| Applications per week | no limit (YC: 5) |
| New email drafts per day | 50 |
| Emails per day / per hour | 20 / 8 |
| Gap between emails | 45 s, plus up to 30 s jitter |
| LinkedIn invites / messages per day | 15 / 15 |
| Quiet hours for outreach | off |
| Follow-up after | 7 days |

`veyro budgets` shows every value and where it came from. Change one with
`veyro budgets set <key> <value> [--board <id> | --channel <channel>]`, in
`veyro.config.yml`, or in **Settings** in the UI.

**Resumes.** Keep as many variants as you like in `profile/resume/*.md`. Each is
rendered once to a one-page PDF and scored against ATS checks. For each job,
VEYRO scores every variant on skills, JD keywords, role and company fit, uses the
best one and keeps the reason. When two variants are close, a small model can
break the tie (`resumes.ai-tiebreak` in the config). `veyro resume pick --url <job url>`
shows the scores.

## Connectors

| Connector | Kind | Status | Flows |
|---|---|---|---|
| Company ATS (Greenhouse, Lever, Ashby, ...) | ATS | stable | find (API), apply (Playwright) |
| YC (Work at a Startup) | directory | stable | research, find, apply |
| LinkedIn | board | stable | find, apply, people, send |
| Naukri, Instahyre, Wellfound, Indeed, Hirist, hackajob, Cutshort, Shine | board | stable | find, apply |
| Foundit, Glassdoor, Uplers, Arc.dev, Google Jobs | board | beta | find, apply |
| Gmail | channel | stable | draft, send |

`veyro connectors --all` lists them with their state on your machine. Turn one
off with `connectors: { <id>: { enabled: false } }` in `veyro.config.yml`.

## Get started

### Prerequisites

- **Node 22.13+** (VEYRO uses the built-in `node:sqlite`): `node --version`
- **Python 3** with `openpyxl`, for the YC harvest: `pip install openpyxl`
- **Claude Code** with the **Claude in Chrome** extension, for the board flows
- **Google Chrome**, signed in to the boards you want VEYRO to use
- A **Gmail app password**, only once you want to send email

### 1. Install

```bash
git clone https://github.com/rahul-j0shi/VEYRO.git veyro
cd veyro
npm run setup          # root deps, UI deps, Playwright's Chromium
```

### 2. Your profile

```bash
node bin/veyro.mjs profile init       # copies profile.example/ to profile/ and asks the essentials
```

Then fill in the rest on the UI's **Profile** page, or edit the files in
`profile/` directly: `me.yml` (who you are, experience, pay, notice, locations,
skills), your resume variants in `resume/*.md`, and your outreach voice in
`outreach/cold-email.yml`. Anything you don't know yet can stay `ASK`: flows skip
forms that need it and ask you once. `veyro profile schema` lists every field and
what's still missing.

Coming from career-ops? Copy its user files into `profile/` and run
`node bin/veyro.mjs import career-ops`.

### 3. Database and resumes

```bash
node bin/veyro.mjs init               # creates data/veyro.db
node bin/veyro.mjs resume build       # renders every resume variant
node bin/veyro.mjs status             # counts, your computed experience, what's still ASK
```

### 4. Configuration (optional)

```bash
cp veyro.config.example.yml veyro.config.yml
```

Budgets, which connectors are on, the default boards for a run, the model, and
the resume tie-break all live here. `veyro config` prints what's in effect.

### 5. Gmail (optional, for email)

```bash
cp .env.example .env
```

Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` (Google Account → Security → 2-Step
Verification → App passwords). Check it with `node bin/veyro.mjs email test`.
The credentials stay in `.env` and only `src/libs/platform-mail` reads them.

### 6. Boards

1. Sign in to each board in Chrome yourself. VEYRO never signs in for you.
2. Upload a resume to each board's profile: `node bin/veyro.mjs resume export <variant>`
   prints the PDF path; record it with `node bin/veyro.mjs resume synced <board> <variant>`.
3. In the UI, **Settings → Connectors** has a sign-in checklist. Signed-out boards
   are left out of runs.

### 7. Run the UI

```bash
npm run ui                            # http://localhost:4317 (set VEYRO_PORT to change)
npm run ui:dev                        # with hot reload
```

| Page | What you do there |
|---|---|
| **Dashboard** | Counts, latest applications, the kill switch |
| **Inbox** | Everything waiting on you (a run's questions, profile gaps, unanswered form questions) and the jobs ready to apply |
| **Runs** | Start Find, Apply and Reach out; pre-flight checks; live logs; history |
| **Applications** | The tracker; update a status |
| **Outreach** | Write or edit a message, attach a resume, send now or save to Gmail drafts |
| **Discover** | Listings and companies |
| **Resumes** | Previews, ATS scores, PDFs, which board holds which version |
| **Profile** | Your profile by section, with what's left to fill |
| **Settings** | Budgets, connectors, the kill switch, the Chrome check |

Runs that need a browser open a Claude Code window running the same skill. Claude
in Chrome needs one approval there; everything else is pre-allowed. When a run
needs you, it asks in the **Inbox**.

### 8. Use it from Claude Code

Open Claude Code in the repo (`claude`) and ask in plain words, or use a skill:

| Ask | Does |
|---|---|
| `/veyro-find` | scan, screen and triage; fill the queue |
| `/veyro-apply` "up to 10 per board" | apply to what fits, within budgets |
| `/veyro-apply` "dry run on Naukri" | fill forms without the final click |
| `/veyro-reachout` | send the emails and LinkedIn notes collected, plus follow-ups |
| `/veyro-evaluate <job url>` | a full read of one role |
| `/veyro-track` | status, replies, interviews, outcomes |
| `/veyro-resume` | change, rebuild or export a resume |
| `/veyro-research <company>` | company, founders, ATS board |
| `/veyro-interview` | prep, practice, debrief |

Or from the CLI alone:

```bash
node bin/veyro.mjs find               # scan + screen + triage
node bin/veyro.mjs queue --limit 20   # what's ready to apply
node bin/veyro.mjs apps               # the tracker
node bin/veyro.mjs budgets            # every limit and its source
node bin/veyro.mjs stop "travelling"  # kill switch on; `go` clears it
node bin/veyro.mjs backup             # snapshot the DB
node bin/veyro.mjs                    # every command
```

## Privacy

Your data leaves your machine only where you send it: applications to the boards
you chose, email through your Gmail, and prompts to the model you use.
`profile/`, `data/`, `.env` and `veyro.config.yml` are gitignored. Don't commit
them, and don't paste them into issues.

## Tests

```bash
npm test                  # unit tests: kernel, gates, budgets, connectors, resumes, outreach, CLI
npm run typecheck         # UI type check
npm run test:e2e          # end to end on your own data, read-only (needs data/veyro.db)
```

## Contributing

Contributions are welcome, new connectors most of all. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first: it covers setup, where each kind of
change goes, and the rules that keep VEYRO safe to run. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as
[SECURITY.md](SECURITY.md) describes.

## License

[MIT](LICENSE)
