# VEYRO design

## Why

career-ops did the job but: (1) it burns tokens, (2) it never applies, (3) it
never sends mail, (4) it rebuilds the resume for every JD, (5) most of its
features are noise for one person. VEYRO keeps career-ops's engine and drops
the rest, around one profile.

## Principles

- **Tailored to one profile.** `profile/` holds everything about the candidate;
  flows answer from it and ask only for what's missing (`ASK` values), then
  write the answer back.
- **Adapter pattern.** Every source is a connector (`core/connector.mjs`).
  Pipelines know only the contract, never a source.
- **Nothing leaves the repo.** One SQLite file (`data/veyro.db`) holds records
  and artifacts (markdown as TEXT, PDFs as BLOB). `profile/`, `data/` and
  `exports/` are gitignored; the GitHub repo is code only.
- **Zero tokens where code can do it.** Scanning, dedupe, prescore, keyword
  match, ATS check and PDF rendering are code. LLM calls are kept for reading
  JDs that code can't judge and for writing outreach.
- **Resumes are rendered once.** Two variants (`data-ai`, `backend`) in
  Markdown, rendered to PDF with pandoc + the CV template + Chromium, stored in
  `resume_variants`. A keyword picker chooses the variant per JD.

## Pipelines

| Pipeline | Does | Connectors |
|---|---|---|
| research | companies, founders, ATS boards -> `companies`, `people` | yc, ats (employers db, VC seeds) |
| find | listings -> dedupe -> prescore -> `listings`, `screenings` | yc, ats, every job board |
| apply | submit to fitting listings, autonomously within caps and cooldowns | boards (Claude in Chrome), ats (Playwright), yc |
| reachout | application/referral/cold emails, LinkedIn notes and DMs | gmail, linkedin |

Apply is autonomous by decision (2026-12-12): it submits without a per-item
review, gated by per-board caps, company cooldowns (same company + similar
title in 30 days, max 2 per company per 14 days) and the hard-skip rules of the
answer bank (EEO, IDs, consent ticks, CAPTCHAs, unknown required questions).

## Resume delivery

| Connector type | resumeMode | How |
|---|---|---|
| Job boards (LinkedIn, Naukri, Indeed, Instahyre, Cutshort, hackajob, Wellfound, Shine, Hirist, YC) | `profile` | The board uses the resume on the profile. `board_resume_sync` records which variant is there; re-sync only when the variant's PDF hash changes |
| Company ATS forms | `per-application` | Playwright uploads the picked variant's PDF, exported from the DB |
| Email | `attachment` | The gmail channel attaches the PDF (IMAP draft / SMTP), not the Gmail connector, which can't attach |

## Prerequisites

Chrome signed in to every board; Claude in Chrome enabled; a Gmail app password
in `.env` for the reach-out channel; each board's profile resume uploaded once.
