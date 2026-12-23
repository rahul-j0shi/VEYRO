# Configuration

Three places, each with one job:

| Where | What | In git? |
|---|---|---|
| `profile/` | everything about you: facts, CV, resumes, answers, templates | no (gitignored) |
| `veyro.config.yml` | how this install behaves: connectors on/off, budgets, model | no (copy `veyro.config.example.yml`) |
| `.env` | secrets: Gmail credentials only | no (copy `.env.example`) |

Values you set in the UI (Settings) or with `veyro budgets set` are stored in
the database and win over `veyro.config.yml`. `node bin/veyro.mjs config` prints
the config in force.

## Budgets

Every limit the gates enforce is a budget with a system default. Look one up
in this order, first match wins:

1. a setting from the UI or CLI (`veyro budgets set <key> <value> [--board <id> | --channel <c>]`)
2. `veyro.config.yml` → `budgets.boards.<id>` or `budgets.channels.<c>`
3. the connector's own limit (its descriptor, e.g. YC allows 5 applications a week)
4. the global value (setting, then `budgets.global`), then the system default

`off` means no limit. `veyro budgets` lists every value with where it comes from.

| Key | Scope | Default | What it limits |
|---|---|---|---|
| `applications.per-run` | board | 10 | applications on one board in one run |
| `applications.per-day` | board | 30 | applications on one board in 24 hours |
| `applications.per-week` | board | none (YC 5) | applications on one board in 7 days |
| `applications.min-gap-seconds` | board | 15 | seconds between two submits on a board |
| `applications.total-per-day` | global | 60 | applications across all boards in 24 hours |
| `drafts.per-day` | global | 50 | new outreach drafts in 24 hours |
| `outreach.per-day` | channel | email 20, LinkedIn 15 / 15 | messages per channel in 24 hours |
| `outreach.per-hour` | channel | email 8 | messages per channel in one hour |
| `outreach.min-gap-seconds` | channel | email 45, LinkedIn 20 | seconds between two messages |
| `outreach.jitter-seconds` | channel | email 30, LinkedIn 10 | random extra seconds added to the gap |
| `outreach.quiet-hours` | channel | off | local hours with no sending, e.g. `22:00-08:00` |
| `followup.after-days` | global | 7 | days before one follow-up is drafted |

Channels: `email`, `linkedin_invite`, `linkedin_dm`. Quiet hours use `timezone`
from the config (an IANA name), else this machine's zone.

**Protecting a personal Gmail account.** Gmail limits how much one account
sends, and bursts of near-identical mail look like spam. The defaults keep
sending slow and irregular: at most 20 a day and 8 an hour, at least 45 seconds
apart plus up to 30 seconds of jitter. Lower them if you're unsure; set quiet
hours to keep mail to your waking day.

### Fetch and research budgets

| Key | Scope | Default | Meaning |
|---|---|---|---|
| `fetch.per-run` | board | 20 | new jobs per board that one fetch sends on to triage and the queue, best and freshest first |
| `fetch.pages-per-run` | board | 5 | pages or API calls one fetch reads per board |
| `research.per-day` | global | 30 | companies researched in 24 hours |
| `research.browser-per-day` | global | 10 | company or people lookups in your browser (LinkedIn) in 24 hours |
| `research.ttl-days` | global | 30 | days before a company is researched again |

LinkedIn and Naukri default to `applications.per-day: 10` and `applications.min-gap-seconds: 60`.

## Targeting

What a fetch searches for and keeps comes from `targets` in `profile/me.yml`: your roles open
whole families (backend, data, AI/ML, frontend, ...), adjacent roles are matched as phrases,
and seniority words are judged against your experience band. `profile/targeting.yml` (see
`profile.example/`) can add families, and title words that always keep or always drop a job.
`veyro targeting` prints what's in effect; `veyro targeting --title "Some Title"` shows how one
title would be judged.

## Turning boards on and off

Settings → Connectors has a switch per board, or `veyro connectors on|off|default <id>`. The
switch wins over `connectors.<id>.enabled` in veyro.config.yml, which wins over the board's
default. LinkedIn, Naukri and Indeed are off by default because their terms forbid automated
use; turning one on means accepting the risk to your account.

## veyro.config.yml

```yaml
timezone: Asia/Kolkata
connectors:
  glassdoor: { enabled: false }       # off: its flows disappear everywhere
budgets:
  global: { applications.total-per-day: 40 }
  boards:
    naukri: { applications.per-day: 20 }
  channels:
    email: { outreach.per-hour: 6, outreach.quiet-hours: "22:00-08:00" }
resumes:
  ai-tiebreak: false                  # a small model settles close resume picks
  tiebreak-margin: 0.1
runs:
  default-boards: [naukri, linkedin]  # ticked by default in Scan & Apply
  launcher: headless                  # headless: background, approvals in the Inbox | terminal: a Claude Code window
  inherit-setup: false                # true: also load your own Claude Code plugins, MCP servers, hooks and settings in runs
  approval-timeout-minutes: 15        # no answer in the Inbox within this long is a no
  max-turns: 300                      # ceiling on one run's Claude Code turns
  max-budget-usd: 5                   # optional: stop a run at this estimated spend
agent:
  model: sonnet                       # sonnet | opus | haiku | a full model id
  effort: medium
```

## Claude Code sign-in

VEYRO starts the official `claude` binary with whatever sign-in you gave Claude Code
yourself (`claude auth login` for a Claude account, or `ANTHROPIC_API_KEY`). It reads
only the summary `claude auth status` prints (which kind of sign-in, and until when),
never a token, and passes no credential to Claude Code. Claude in Chrome works only
with a Claude account sign-in, so with an API key the board flows that run in Chrome
are unavailable and the code flows still run. Following Anthropic's terms for Claude
Code is up to you: see https://code.claude.com/docs/en/legal-and-compliance.

## Per-board flows

A board's steps are Markdown playbooks in `connectors/<id>/flows/`. Your own version of
one goes in `profile/flows/<id>/<file>` and runs use it instead. Edit it on the board's
page (**Customise**, **Reset to default**) or with `veyro flows`:

```bash
node bin/veyro.mjs flows naukri                       # which file each flow follows
node bin/veyro.mjs flows show naukri apply            # the default and your version
node bin/veyro.mjs flows set naukri apply < mine.md   # use your version
node bin/veyro.mjs flows reset naukri apply           # back to the default
```

## Presets

Saved run settings: `veyro presets save "Morning sweep" apply '{"boards":["naukri"],"cap":5,"dryRun":true}'`,
then `veyro presets run "Morning sweep"`, or **Runs → Presets** in the UI.

## Gmail credentials

Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env`: an **app password**
(Google Account → Security → 2-Step Verification → App passwords), never your
account password. Only `src/libs/platform-mail` reads them; they are never
written to the database, the config, logs or run events. Without them the Gmail
connector stays inactive and `veyro connectors --all` says so. Check them with
`node bin/veyro.mjs email test`.

## Profile

`node bin/veyro.mjs profile init` copies `profile.example/` to `profile/` on the
first run and asks the essentials one by one. The Profile page in the UI shows
every section with its progress. A value of `ASK` means "needed and unknown":
forms that need it are skipped until you fill it (the Inbox lists them).

Resume variants: one Markdown file per variant in `profile/resume/`, with front
matter `slug`, `label`, `title`, `default`, and what the matcher reads:
`keywords`, `roles`, `skills`, `industries`. Add as many as you have real
targets; `veyro resume pick --url <job>` shows which one a job gets, and why.
