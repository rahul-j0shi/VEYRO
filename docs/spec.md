# VEYRO design

## Why

Most job-search tools draft and stop there. They burn tokens on work code can do,
never apply, never send mail, and rebuild the resume for every JD. VEYRO does the
whole loop for one person, around one profile, and spends a model call only where
judgment is needed.

## Principles

- **One profile per install.** `profile/` holds everything about the candidate;
  flows answer from it and ask only for what's missing (`ASK` values), then
  write the answer back. Nothing personal lives in code, skills or playbooks.
- **Descriptor + adapter.** Every source is a connector (`src/connectors/define.mjs`):
  a data-only descriptor and an optional code adapter, loaded as a kernel plugin.
  Pipelines know only the contract and the flow names, never a source.
- **Composable by construction.** The kernel (`src/kernel`) records every effect
  a plugin makes with its inverse and runs a plugin only while the services it
  needs exist (spatiotemporal composability, after Cordis).
- **Nothing leaves the repo.** One SQLite file (`data/veyro.db`) holds records
  and artifacts (markdown as TEXT, PDFs as BLOB). `profile/`, `data/` and
  `exports/` are gitignored; the GitHub repo is code only.
- **Zero tokens where code can do it.** Scanning, dedupe, prescore, keyword
  match, ATS check and PDF rendering are code. LLM calls are kept for reading
  JDs that code can't judge and for writing outreach.
- **Resumes are rendered once.** A few fixed variants in Markdown, rendered to
  PDF with the CV template + Chromium, stored in `resume_variants`. A matcher
  chooses the variant per job (skills, keywords, role, company), with reasons.
- **Limits are budgets.** Every cap, gap and cadence is a budget with a system
  default, overridable per board or channel; the gates enforce them.

## Pipelines

| Pipeline | Does | Connectors |
|---|---|---|
| research | companies, founders, ATS boards -> `companies`, `people` | yc, ats (employers db, VC seeds) |
| find | listings -> dedupe -> prescore -> `listings`, `screenings` | yc, ats, every job board |
| apply | submit to fitting listings, autonomously within caps and cooldowns | boards (Claude in Chrome), ats (Playwright), yc |
| reachout | application/referral/cold emails, LinkedIn notes and DMs | gmail, linkedin |

Apply is autonomous by decision: it submits without a per-item review, gated by
the budgets (per run, day and week per board, a total per day), company
cooldowns (same company + similar title in 30 days, max 2 per company per 14
days) and the hard-skip rules of the answer bank (EEO, IDs, consent ticks,
CAPTCHAs, unknown required questions).

## Resume delivery

| Connector type | resumeMode | How |
|---|---|---|
| Job boards (LinkedIn, Naukri, Indeed, Instahyre, Cutshort, hackajob, Wellfound, Shine, Hirist, YC, ...) | `profile` | The board uses the resume on the profile. `board_resume_sync` records which variant is there; re-sync only when the variant's PDF hash changes |
| Company ATS forms | `per-application` | The matched variant's PDF, exported from the DB, is uploaded with the form |
| Email | `attachment` | The gmail channel attaches the PDF (IMAP draft / SMTP), not the Gmail connector, which can't attach |

## Prerequisites

Chrome signed in to every board; Claude in Chrome enabled; a Gmail app password
in `.env` for the reach-out channel; each board's profile resume uploaded once.
