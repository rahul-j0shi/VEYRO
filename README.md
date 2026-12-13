# VEYRO

A personal job-search engine, tailored to one profile (mine). It researches
companies, finds openings, **applies**, and **sends** outreach, inside gates
enforced in code, with every record and every generated file kept in one local
SQLite database.

Based on [career-ops](https://github.com/career-ops-hq/career-ops) (MIT): its
scanners, scoring, ATS checks and CV renderer are vendored under
`vendor/career-ops/` and built on. VEYRO is an independent project, not
affiliated with or endorsed by career-ops.

## How it works

| Piece | What it is |
|---|---|
| **Connectors** (`connectors/<id>/`) | One adapter per source. Each implements some of `research`, `find`, `apply`, `reachout`, as code (YC directory, company ATS APIs, Gmail) or as a playbook Claude runs in Chrome on my signed-in boards (LinkedIn, Naukri, Instahyre, Wellfound, Indeed, Hirist, hackajob, Cutshort, Shine, Foundit, Glassdoor, Uplers, Arc.dev, YC) or in Playwright (company ATS forms, where file upload works). |
| **Skills** (`.claude/skills/`) | The flows: `/veyro-apply`, `/veyro-find`, `/veyro-research`, `/veyro-reachout`, `/veyro-resume`, `/veyro-evaluate`, `/veyro-interview`, `/veyro-track`. |
| **CLI** (`bin/veyro.mjs`) | Everything deterministic: scanning, screening, the queue, cooldowns, submit gates, resumes, email, the tracker. The skills call it instead of spending tokens. |
| **Gates** | A submit or send needs a `claim` first: kill switch, per-run and daily caps per board, company cooldowns, no repeat contact in 30 days, pacing, dry runs. |
| **Storage** | `data/veyro.db` (gitignored). Markdown as text, PDFs and screenshots as blobs. Schema: `core/schema.sql` + `core/migrations/`. |
| **Resumes** | Two fixed variants (Data & AI, Backend) in `profile/resume/*.md`, rendered once to a one-page PDF (ATS 99/100) and reused. No per-JD rewriting. |
| **Profile** | `profile/` (gitignored): CV, facts, targeting, answer bank, outreach templates. `profile.example/` shows the shape. |
| **UI** (`ui/`) | Dashboard, queue, applications, listings, companies, outreach, resumes, and the kill switch. |

More: [docs/architecture.md](docs/architecture.md), [docs/structure.md](docs/structure.md), [docs/spec.md](docs/spec.md).

## Prerequisites

- **Node 22.13+** (uses the built-in `node:sqlite`). Check: `node --version`.
- **Python 3** with `openpyxl` (the YC harvest scripts): `pip install openpyxl`.
- **Claude Code**, with the **Claude in Chrome** extension connected, for the apply and LinkedIn flows.
- **Google Chrome**, signed in to every board you want VEYRO to use (see step 6).
- A **Gmail app password** for sending email (step 5). Optional until you use `/veyro-reachout`.

## Run it

### 1. Install

```bash
git clone git@github.com:rahul-j0shi/VEYRO.git veyro
cd veyro
npm run setup          # root deps, UI deps, and Playwright's Chromium (PDFs + ATS forms)
```

### 2. Profile

```bash
cp -r profile.example profile
```

Fill in `profile/me.yml` (identity, contact, experience start date, comp,
notice, locations, skills) and `profile/cv.md`, then write your resume variants
in `profile/resume/*.md` (`profile.example/resume/example.md` shows the format).
Anything you don't know yet can stay `ASK`: flows skip forms that need it and
ask you once.

Coming from career-ops? Copy its user files into `profile/` instead
(`cv.md`, `config/profile.yml`, `modes/_profile.md`, `modes/_brief.md`,
`article-digest.md`, `portals.yml`, `data/`, `reports/`, `jds/`, `output/`).

### 3. Database

```bash
node bin/veyro.mjs init                    # creates data/veyro.db
node bin/veyro.mjs import career-ops       # optional: loads an existing career-ops data folder (reads profile/)
node bin/veyro.mjs resume build            # renders the resume variants into the DB
node bin/veyro.mjs status                  # counts, your computed experience, what's still ASK
```

### 4. The UI

```bash
npm run ui             # builds and starts the UI
```

Open **http://localhost:4317**. The port defaults to **4317**; to use another
one, set it when starting: `VEYRO_PORT=5000 npm run ui`. For development with
hot reload: `npm run ui:dev`.

The UI only listens on this machine (127.0.0.1), and it's where you run VEYRO:

| Page | What you do there |
|---|---|
| **Dashboard** | Counts, latest applications, and the kill switch (**Stop everything** / **Resume**) |
| **Runs** | Start **Find**, **Apply** (pick boards, cap per board, model, dry run) and **Reach out**; pre-flight checks with fixes; history |
| **Run page** | The live log, a **Stop run** button, and anything the run is waiting on |
| **Needs you** | Answer what a running run asks (questions, "solve the CAPTCHA then press Done"), fill profile gaps, answer form questions the bank didn't cover |
| **Queue / Applications / Listings / Companies** | Filter, page through, open details; update an application's status |
| **Outreach** | Write or edit a message, pick the resume to attach, **Send now** or **Save to Gmail drafts** |
| **Resumes** | Previews, ATS scores, PDF downloads, which board holds which version |
| **Profile** | Edit your facts, CV, answer bank, outreach templates and resume variants (saving a variant rebuilds its PDF) |
| **Settings** | Daily caps and pacing per board and per channel, the kill switch, the Chrome extension check |

Scan & Apply, Reach-out and the sign-in check open a **Claude Code window**
(GNOME Terminal) running the same skill. Claude in Chrome needs an approval
that a background `claude -p` session can't give, so you approve Chrome once in
that window; everything else is pre-allowed: the `veyro` CLI, a few read-only
engine scripts, Claude in Chrome and Playwright. Before the window opens, the
run checks Claude Code, Chrome and the extension, and stops with the fix if one
is missing. Progress lands on the run's page, and when it needs you it asks on
**Needs you**. **Stop** closes the window's session. Without a desktop terminal
the run's log prints the command to start it yourself (`bash data/runs/<id>/run.sh`).

**Sign in first.** The Boards page has a sign-in checklist: VEYRO never signs in
for you. Sign in to each board in Chrome, then press **I've signed in** (or
**Check all in Chrome**). Signed-out boards are left out of Scan & Apply.

### 5. Gmail (for emails)

```bash
cp .env.example .env
```

Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` (Google Account → Security →
2-Step Verification → App passwords). Check it with `node bin/veyro.mjs email test`.

### 6. Job boards (once)

1. In Chrome, sign in to the boards you'll use: LinkedIn, Naukri, Instahyre,
   Wellfound, Indeed, Hirist, hackajob, Cutshort, Shine, Foundit, Glassdoor, Uplers, Arc.dev, YC (Work at a Startup).
2. Upload a resume to each board's profile: `node bin/veyro.mjs resume export data-ai`
   (or `backend`) prints the PDF path. Then record it:
   `node bin/veyro.mjs resume synced naukri backend`.
   `node bin/veyro.mjs resume boards` shows which boards are missing or stale.

### 7. Use it

Open Claude Code in the repo (`claude`) and ask in plain words, or use a skill:

| Ask | Does |
|---|---|
| `/veyro-find` | scan company career pages and YC, screen for free, triage on Haiku, fill the queue |
| `/veyro-apply` "apply up to 10 per board" | sweep the boards and the queue and submit what fits, within caps |
| `/veyro-apply` "dry run on Naukri" | fill forms without the final click, to check the answers |
| `/veyro-reachout` | send the emails and LinkedIn notes the apply sweep collected, plus follow-ups |
| `/veyro-evaluate <job url>` | a full read of one role before deciding |
| `/veyro-track` | status, replies, interviews, outcomes |
| `/veyro-resume` | change, rebuild or export a resume variant |
| `/veyro-research <company>` | company, founders, ATS board |
| `/veyro-interview` | prep, practice, debrief |

Without Claude, the code parts run on their own:

```bash
node bin/veyro.mjs find                 # scan + screen + triage
node bin/veyro.mjs queue --limit 20     # what's ready to apply
node bin/veyro.mjs apps                 # the tracker
node bin/veyro.mjs stop "travelling"    # kill switch on;  node bin/veyro.mjs go  to clear
node bin/veyro.mjs backup               # snapshot the DB to data/backups/
node bin/veyro.mjs                      # every command
```

## Tests

```bash
npm test             # unit: gates, cooldowns, outreach, screening, resume parsing and picking, connectors
npm run test:e2e     # end to end on your real data, read-only:
                     #   CLI flows on a throwaway copy of data/veyro.db (dry-run apply, caps, kill switch, outreach, resumes)
                     #   the UI in Chromium: every count, filter and page checked against the DB (starts the UI if needed)
```
