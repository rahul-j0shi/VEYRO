# Glassdoor India (`glassdoor.co.in`): connector `glassdoor`

**Untested playbook**: written from the board's public layout. After the first run, add the quirks here.

- Sign-in: Glassdoor account; signed out → ask / report.
- Search: `glassdoor.co.in/Job/` with the keyword and location boxes; filter **Date posted** → last week and
  **Easy Apply only** when available. Glassdoor has no reliable experience filter: read the JD for the years.
- Most listings send you to the company site → record `External` (the ATS pass may apply there). Only jobs with
  **Easy Apply** are applied to here.
- Record every card you screen with `veyro record listings` (connector `glassdoor`).
- Glassdoor shows rating / salary-estimate popups and sign-up modals: close them; never accept marketing opt-ins.
- Confirm: "Application submitted" / "Your application has been sent". Write the exact text here once seen.
