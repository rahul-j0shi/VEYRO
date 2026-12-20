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
agent:
  model: sonnet                       # sonnet | opus | haiku | a full model id
  effort: medium
```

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
