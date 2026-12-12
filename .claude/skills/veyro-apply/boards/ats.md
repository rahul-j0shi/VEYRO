# Company career pages (Greenhouse, Lever, Ashby, Workable, ...): connector `ats`

Applications on the employer's own ATS. These forms need no login, and they take
a resume **upload** per application, so this pass uses the **Playwright MCP**
browser (file upload works there), not Claude in Chrome.

## Queue

```bash
node bin/veyro.mjs queue --connector ats --priority must_apply --limit 20
node bin/veyro.mjs queue --connector ats --region india
```

Board passes also record `External` roles; those with a Greenhouse / Lever / Ashby /
Workable / Recruitee / SmartRecruiters URL belong here too.

## Before opening a form

1. Liveness: `node vendor/career-ops/check-liveness.mjs <url>` (public ATS APIs first). Closed → record `SKIP` with note `closed`. Uncertain is not closed.
2. Re-read the JD (Step 1) and `veyro check`.
3. Pick the resume variant: `data-ai` for Data / AI roles, `backend` for backend / platform / founding-engineer roles. Export it: `node bin/veyro.mjs resume export <variant>` prints the PDF path under `exports/`. (Until the resume engine lands, use the newest matching PDF in `profile/output/`.)

## Fill

- Playwright MCP: `browser_navigate` → `browser_snapshot` → fill by the field's own label → `browser_file_upload` for the resume field with the exported path.
- Workday, iCIMS, Taleo, Oracle and other account-gated ATSs need a login: record `External` with note `account required` and leave it for Rahul.
- Greenhouse / Lever / Ashby "Why us?" / cover-letter boxes: 3–5 sentences, company line first, facts from the answer bank.
- Same stop-and-skip rules (EEO, IDs, consent ticks, CAPTCHAs, uncovered questions).

## Confirm

Greenhouse: "Thank you for applying" / application confirmation page. Lever: "Application submitted". Ashby: "Thanks for applying" / "Application submitted". Workable: "Your application has been submitted". Record `channel: "ats"` and `resume: "<variant>"`.
