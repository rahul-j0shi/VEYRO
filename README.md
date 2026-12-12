# VEYRO

A personal job-search engine, tailored to one profile (mine). It researches
companies, finds openings, applies, and runs outreach, with every record and
every generated file kept in one local SQLite database.

Based on [career-ops](https://github.com/career-ops-hq/career-ops) (MIT): its
scanners, scoring, ATS checks and CV renderer are vendored under
`vendor/career-ops/` and built on. VEYRO is an independent project, not
affiliated with or endorsed by career-ops.

## How it's built

- **Connectors** (`connectors/<id>/connector.mjs`): one adapter per source.
  Each implements some of four steps (`research`, `find`, `apply`, `reachout`),
  and each step is either code or an agent playbook:
  - code: HTTP/API calls (YC directory, company ATS APIs)
  - `claude-in-chrome`: Claude driving my signed-in Chrome (LinkedIn, Naukri,
    Instahyre, Wellfound, Indeed, Hirist, hackajob, Cutshort, Shine, NextRaise, YC)
  - `playwright`: a browser Claude drives without a session, where file
    upload works (Greenhouse / Lever / Ashby / Workable / ... forms)
- **Pipelines**: research → find → apply, and a separate reach-out flow
  (emails with the resume attached, LinkedIn notes and DMs).
- **Storage**: `data/veyro.db` (SQLite, gitignored). Markdown is stored as
  text, PDFs as blobs. Schema: `core/schema.sql`.
- **Resumes**: two fixed variants (Data/AI, Backend), rendered once from
  Markdown and reused. No per-JD resume rewriting, so no tokens spent on it.
- **Profile**: `profile/` (gitignored) holds everything about me: CV, facts,
  targeting, answer bank, outreach templates. `profile.example/` shows its shape.

## Prerequisites

- Node 22.13+ (built-in `node:sqlite`), Python 3 with `openpyxl`, `pandoc`
- Claude Code with Claude in Chrome, and Chrome signed in to each job board
- `npx playwright install chromium` for the PDF renderer and ATS forms

## Quick start

```bash
npm install
node bin/veyro.mjs init                 # create data/veyro.db
node bin/veyro.mjs import career-ops    # one-time import of an existing career-ops data folder
node bin/veyro.mjs status
```

Design: [docs/spec.md](docs/spec.md).
