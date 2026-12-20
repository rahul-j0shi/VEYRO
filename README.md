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

- **Find:** fetches the newest jobs for your target roles from company career pages
  (Greenhouse, Lever, Ashby and more), public job feeds, the YC directory and job boards,
  screens and scores each one against your profile for free, researches the company,
  and has a small model triage each board's best new jobs, within a fetch budget per board.
- **Apply:** fills and submits applications on the boards you're signed in to, or
  on company ATS forms, using whichever of your resumes fits each job best.
- **Reach out:** finds the right people at a company, drafts cold emails and
  LinkedIn notes, sends them at a safe pace, and follows up.
- **Track:** one tracker for applications, replies, interviews and outcomes, with a
  local web UI where you start runs, watch them live and answer what they ask.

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

**Runs.** A run that needs Claude starts the official Claude Code in the background
(`claude -p`, streaming its steps as JSON). Each step shows on the run's page as it
happens. Anything Claude Code would ask permission for goes to VEYRO's own MCP server,
which puts it in your Inbox as **Allow** / **Say no**: Claude in Chrome once per run,
anything outside the run's usual steps one step at a time, and never credentials or
Claude Code's own sign-in. Questions come to the Inbox the same way.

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
| New jobs per board sent on to the queue in one fetch | 20 |
| Companies researched per day | 30 |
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

| Connector | How it reads | Status | Flows | Default |
|---|---|---|---|---|
| Company ATS (Greenhouse, Lever, Ashby, ...) | public APIs, as code | stable | find, apply (Playwright) | on |
| Public feeds: Remotive, RemoteOK, Himalayas, HN "Who is hiring", We Work Remotely | public APIs and feeds, as code | beta | find | on |
| YC (Work at a Startup) | public pages, as code | stable | research, find, apply | on |
| Instahyre, Wellfound, Hirist, hackajob, Cutshort, Shine | your Chrome | stable | find, apply | on |
| Foundit, Glassdoor, Uplers, Arc.dev, Google Jobs | your Chrome | beta | find, apply | on |
| LinkedIn | your Chrome | stable | find, apply, people, send | **off**: its terms ban automation |
| Naukri | your Chrome | stable | find, apply | **off**: its terms ban automation |
| Indeed | your Chrome | stable | find only | **off**: its terms ban automating Indeed Apply |
| Gmail | your app password | stable | draft, send | on once `.env` has it |

Each board has an on/off switch in **Settings → Connectors** (or `veyro connectors on|off <id>`).
LinkedIn, Naukri and Indeed are off until you turn them on, because their terms forbid automated
use and they restrict accounts they catch; turning one on means accepting that risk. When on,
LinkedIn and Naukri keep to a human pace (10 applications a day, 60 seconds apart). VEYRO never
applies on Indeed. Most jobs on those boards are also on the company's own careers page, which
VEYRO reads as code: every company board it sees in a listing is added to its scan.

## Get started

### Before you start: a checklist

- [ ] **Node 22.13 or newer**: `node --version` (VEYRO uses the built-in `node:sqlite`)
- [ ] **Python 3** with `openpyxl`, for the YC directory: `pip install openpyxl`
- [ ] **Claude Code**, installed and signed in by you ([install](https://code.claude.com/docs/en/setup), and [sign-in options](#claude-code-sign-in) below)
- [ ] **Google Chrome** with the **[Claude in Chrome](https://code.claude.com/docs/en/chrome)** extension, signed in to the same Claude account, for the boards that run in your browser
- [ ] Your **job boards**, signed in to in Chrome by you
- [ ] Optional: a **Gmail app password**, once you want VEYRO to send email

You can skip Chrome and the boards at first: company career pages, public job feeds and YC
run as code, without a browser.

### Quick start: from clone to your first dry run

Copy and paste these one block at a time.

```bash
# 1. Get the code and install everything (root, UI, and Playwright's Chromium)
git clone https://github.com/rahul-j0shi/VEYRO.git veyro
cd veyro
npm run setup
```

```bash
# 2. Create your profile: copies profile.example/ to profile/ and asks the essentials
node bin/veyro.mjs profile init
```

```bash
# 3. Create the database and render your resumes
node bin/veyro.mjs init
node bin/veyro.mjs resume build
```

```bash
# 4. Start the UI
npm run ui
```

5. Open **http://localhost:4317** and go to **Settings → Setup**. It checks each piece in
   order (Claude Code and its sign-in, Chrome and the extension, your profile and resumes,
   board sign-ins, Gmail) and tells you the one fix for anything that isn't green.
6. On **Runs**, press **Run find**. It reads company career pages, public job feeds and YC,
   screens and scores what it finds against your profile, researches the companies, and fills
   **Inbox → Ready to apply**, best score first.
7. On **Runs**, start **Scan & Apply** with **Dry run** ticked (it is by default). It fills
   every form but never presses the final Submit. The first time it uses Chrome, it asks for
   your yes in the **Inbox**. Check the answers on each application, then run it for real.

That's it. Everything else happens in the UI.

### Claude Code sign-in

VEYRO runs the official, unmodified Claude Code on your machine, with the sign-in you set up
for Claude Code yourself. VEYRO never asks for, reads or stores that sign-in, and has no
sign-in of its own. Claude Code offers these options
([Anthropic's guide](https://code.claude.com/docs/en/authentication)):

| Sign-in | How | What works in VEYRO |
|---|---|---|
| A Claude account | `claude auth login` in a terminal | everything, including the board flows in Claude in Chrome |
| An Anthropic API key | set `ANTHROPIC_API_KEY` in your shell | everything that runs as code (find, research, company-site applications in Playwright, email), but not Claude in Chrome, which [needs a Claude account sign-in](https://code.claude.com/docs/en/chrome#prerequisites) |

How you use Claude Code is covered by Anthropic's terms
([Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance),
[Consumer Terms](https://www.anthropic.com/legal/consumer-terms)), and following them is up to
you. **Settings → Setup** shows which sign-in Claude Code is using.

### Everyday use

| You want to | Do this |
|---|---|
| Find new jobs | **Runs → Run find** (all sources, or one) |
| Apply | **Runs → Scan & Apply**: pick boards, a cap per board, dry run or not |
| Answer what a run asks | **Inbox**: questions, "sign in then press Done", and steps that need your yes (**Allow** / **Say no**) |
| Watch a run | its page on **Runs**: every step as it happens, with **Pause**, **Resume** and **Stop** |
| Save a run you repeat | type a name in **Save as preset** on any run form; it then starts from **Runs → Presets** in one click |
| Change how VEYRO works on a board | the board's page → **How VEYRO works on …** → **Customise**; **Reset to default** undoes it |
| Change a limit | **Settings → Budgets**, `veyro budgets set <key> <value>`, or `veyro.config.yml` |
| Turn a board on or off | **Settings → Connectors**, or `veyro connectors on <id>` / `off <id>` |
| Change which titles are kept | edit `targets` in your profile; fine-tune in `profile/targeting.yml`; `veyro targeting --title "..."` shows the verdict |
| Find what you want in the lists | Discover, the Inbox and Applications filter by board, dates (fetched, posted, applied), company, status and score |
| Stop everything now | **Stop everything** on the Dashboard, or `node bin/veyro.mjs stop "reason"` (`go` clears it) |
| Send email | put `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env` (`cp .env.example .env`; [app passwords](https://myaccount.google.com/apppasswords)), check with `node bin/veyro.mjs email test` |
| Upload a resume to a board | `node bin/veyro.mjs resume export <variant>` prints the PDF; after uploading, `node bin/veyro.mjs resume synced <board> <variant>` |
| Come from career-ops | copy its user files into `profile/`, then `node bin/veyro.mjs import career-ops` |

The UI pages:

| Page | What's there |
|---|---|
| **Dashboard** | counts, latest applications, the kill switch |
| **Inbox** | everything waiting on you, and the jobs ready to apply |
| **Runs** | start Find, Scan & Apply, Reach out and presets; live logs; history |
| **Applications** | the tracker; update a status |
| **Outreach** | write or edit a message, attach a resume, send or save to Gmail drafts |
| **Discover** | every job and company VEYRO has seen |
| **Resumes** | previews, ATS scores, PDFs, which board holds which version |
| **Profile** | your profile by section, with what's left to fill |
| **Settings** | Setup, budgets, connectors and sign-ins |

### From Claude Code, without the UI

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

Or the CLI alone: `node bin/veyro.mjs` lists every command (`find`, `queue`, `apps`,
`budgets`, `presets`, `flows`, `stop`, `backup`, ...).

### Configuration (optional)

```bash
cp veyro.config.example.yml veyro.config.yml
```

Budgets, which connectors are on, the boards ticked by default, the model, how runs start
(`runs.launcher: headless` or `terminal`), how long a run waits for your yes
(`runs.approval-timeout-minutes`), and the resume tie-break. `veyro config` prints what's in
effect. See [docs/configuration.md](docs/configuration.md).

## Troubleshooting

| You see | Fix |
|---|---|
| Setup says Claude Code isn't signed in | run `claude auth login` in a terminal, or set `ANTHROPIC_API_KEY`; then reload Setup |
| "Claude in Chrome isn't connected" on a run | Chrome must be open; the extension must be signed in to the **same Claude account** as Claude Code; Claude Code must use a Claude account, not an API key. Run `claude --chrome` once in a terminal, then **Check the extension** on Setup |
| Chrome still won't connect to background runs | set `runs.launcher: terminal` in `veyro.config.yml`: runs open a Claude Code window you approve in |
| A run waits and nothing happens | look in the **Inbox**: it's waiting for an answer or your yes. No answer within `runs.approval-timeout-minutes` counts as a no |
| A board is greyed out on Runs | you're not signed in to it: sign in in Chrome, then **I've signed in** on Settings → Connectors |
| LinkedIn, Naukri or Indeed is missing | they're off by default (their terms forbid automation): turn one on in Settings → Connectors if you accept the risk |
| Good jobs are skipped with "not one of your target roles" | add the role to `targets.roles` in your profile, or a keep word in `profile/targeting.yml` |
| "cap reached" in a run | that board's daily budget is used up; see **Settings → Budgets** |
| Nothing applies at all | the kill switch may be on: **Resume** on the Dashboard |
| Cold-email import errors | add your voice in `profile/outreach/cold-email.yml` (see `profile.example/outreach/`) |
| A port clash on 4317 | `VEYRO_PORT=5000 npm run ui` |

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
