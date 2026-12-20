# Company career pages (Greenhouse, Lever, Ashby, Workable, ...): connector `ats`

Applications on the employer's own ATS. These forms need no login and take a resume
**upload** per application. This pass uses **Claude in Chrome** like every other board:
its `file_upload` tool attaches the exported PDF. Playwright MCP is the fallback only if
Chrome's upload fails on a form.

## Queue

**Newest first** (hard rule): the queue is sorted by posting date. Work it top-down; don't jump to older roles
while fresher fits are waiting.

```bash
node bin/veyro.mjs queue --connector ats --limit 20
node bin/veyro.mjs queue --connector ats --region india --limit 20
```

Board passes also record `External` roles; those with a Greenhouse / Lever / Ashby /
Workable / Recruitee / SmartRecruiters URL belong here too.

## Before opening a form

1. Liveness: `node vendor/career-ops/check-liveness.mjs <url>` (public ATS APIs first). Closed → record `SKIP` with note `closed`. Uncertain is not closed.
2. Re-read the JD (Step 1) and `veyro check`.
3. Pick the resume variant: `data-ai` for Data / AI roles, `backend` for backend / platform / founding-engineer roles. Export it: `node bin/veyro.mjs resume export <variant>` prints the PDF path under `exports/`. (Until the resume engine lands, use the newest matching PDF in `profile/output/`.)

## Fill

- Claude in Chrome: open the job page, find the form (`find` / `read_page`), fill each field by its own label (`form_input`), and attach the resume with `file_upload` on the resume / CV file input, using the absolute path `resume export` printed. Check the upload took (the file name shows next to the field) before going on. "Autofill from resume" buttons: don't use them; fill from `veyro me` and the answer bank.
- If `file_upload` fails on a form twice, fill that form with the Playwright MCP instead (`browser_file_upload`), and note it in the report.
- Workday, iCIMS, Taleo, Oracle and other account-gated ATSs need a login: record `External` with note `account required` and leave it for Rahul.
- "Why us?", cover-letter and "anything else?" boxes: write them by **Writing to a person** in `.claude/skills/veyro-apply/SKILL.md` (company detail, their need, Rahul's evidence, the three links). Link fields: Portfolio / Website `https://rjoshi.fyi`, GitHub `https://github.com/rahul-j0shi`, LinkedIn from `veyro me`; put Tailspin `https://tailspin.rjoshi.fyi` in any "other links" / "project" field.
- Same stop-and-skip rules (EEO, IDs, consent ticks, CAPTCHAs, uncovered questions).

## Confirm

Greenhouse: "Thank you for applying" / application confirmation page. Lever: "Application submitted". Ashby: "Thanks for applying" / "Application submitted". Workable: "Your application has been submitted". Record `channel: "ats"` and `resume: "<variant>"`.
