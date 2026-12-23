# LinkedIn jobs (`linkedin.com/jobs`): connector `linkedin`

Easy Apply only. Jobs without Easy Apply → record `External` (the ATS pass may apply on the company site).

## Search

- Useful URL: `/jobs/search/?keywords=<kw>&f_TPR=r604800&f_AL=true&f_E=2%2C3` (`f_AL` = Easy Apply, `f_E` = level: `2` entry, `3` associate, `4` mid-senior (mostly 4+ years): use those the experience band covers, `f_TPR=r172800` = past 2 days, `f_WT=2` = remote, `f_WT=1,3` = onsite + hybrid). Drop `f_AL` to find external-apply fits.
- LinkedIn keeps the last location and **ignores `location=` in the URL**. Change it with the location filter button: click it, pick **India** from Recent, then filter by city text. For abroad, set the country, and add "visa sponsorship" to the keywords.
- The jobs UI uses obfuscated class names. Get job ids from the `componentkey` attribute (10-digit ids starting 44…) and click that element to load the detail pane, or open `/jobs/view/<id>/` and read `main` innerText after ~3.5 s (the JD starts at "About the job").
- Card text includes "Applied" for jobs already applied to; "Application submitted" near the top of a job page = already applied; "No longer accepting applications" = closed.
- Don't return search-page URLs from JS: the tool blocks query strings.
- For a remote or abroad fit, note the **"Meet the hiring team"** / job-poster card (name + profile link): after applying, record it as a `connect_note` lead (`.claude/skills/veyro-apply/SKILL.md`, **Leads**).

## Easy Apply

- Click "Easy Apply" **once**. The modal is **not** `role=dialog`: find it as the smallest visible `div` whose text starts with "Apply to ". Next / Review / Submit application are inside it.
- Pages: Contact → Resume → (Work experience) → (Education) → Additional Questions → (EEO) → Review.
- Fill only required fields (`required` / `aria-required="true"`), each by its own `aria-label` / `<label for>`. Optional fields (street, X/Twitter, in-hand salary) stay blank.
- Contact may need country code "India (+91)", country "India", and the phone digits only (`contact.phone_digits`).
- Resume page: keep the resume already selected (the profile's current variant).
- Work experience / Education entries may open an edit form: fill the required field there and click the modal's **Save** before Next.
- Text fields showing "Invalid input" want numbers only (2, 2.3, 7.5, 20, 60).
- LinkedIn pre-fills skill-year questions from earlier answers: check each against the bank. "Edit Additional Questions" on the review page goes back.
- EEO page with required fields → stop-and-skip rule (`NeedsInput`).
- Untick "Follow <company>" on the review page.
- To abandon: the modal's **Dismiss**, then **Discard** in "Save this application?". Never leave saved drafts.

## Confirm

"Application submitted".
