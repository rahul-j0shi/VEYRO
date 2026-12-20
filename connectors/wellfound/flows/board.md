# Wellfound (`wellfound.com`): connector `wellfound`

In-platform apply with a short note. Strong source for funded startups (many imported Must Apply roles are here: `veyro queue --connector wellfound`).

- Start with the queue: imported fit roles first. Then search.
- The logged-in `/jobs` feed often hangs on a loader. Use the public role pages, which show apply buttons when signed in: `/role/l/data-engineer/india`, `/role/l/backend-engineer/india`, `/role/l/machine-learning-engineer/india`, `/role/l/software-engineer/<city>` (`?page=N`), and `/role/r/<role>` for remote. They're server-rendered, so `fetch()` + `DOMParser` works for scanning; job links are `/jobs/<id>-<slug>`.
- Cards show `Title Full-time ₹x – ₹y • Location N years of exp <age> ago` with no stack: fetch each job page for the stack (the page also contains other jobs' text, so treat keyword counts as rough). Keep `N years of exp` of 3 or less (2–3 band); skip postings older than ~1 month.
- **Card selectors** (verified 2026-12-13 on `/role/l/data-engineer/india`): each job link is `a[href*="/jobs/<id>-"]`;
  its own card is `a.closest('div[class*="rounded-2xl"]')` (title, `₹xL – ₹yL`, `In office • City` / `Remote only`,
  `N years of exp`); the company is the first line of `a.closest('div[class*="rounded border"]')`, which groups
  several jobs. Never climb further than those two: the next ancestor holds every company on the page and mixes
  their years and salaries. Return at most ~12 rows per call (longer output is truncated).
- The page shows a single number ("3 years of exp"): treat it as the minimum for the 2–3 band.
- **Apply** opens a dialog: "What interests you about working for this company?" Write 3–4 sentences: one specific line about the company from its page, then the user's matching proof from the answer bank. If it says "This job does not support the locations on your profile", choose **I can relocate to…** and pick the job's city.
- After sending, a "Share your AI interview" panel may appear with sharing **on**: turn the switch **off** and click Save.

Confirm: "SUCCESS! YOUR APPLICATION HAS BEEN SENT." in the dialog.
