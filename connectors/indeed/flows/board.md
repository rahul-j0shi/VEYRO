# Indeed (`in.indeed.com`): connector `indeed`

Usually 0–2 fits: at most 3 searches, then move on. In-platform "Easily apply" / "Apply now" only.

## Search

- URL: `/jobs?q=<kw>&l=<City>&fromage=7` (`l=Remote` for India-remote roles). The "Easily apply" `sc=` filter returns **zero** results: don't use it.
- Read cards with JS: `a[data-jk]`. Use the card's enclosing `<li>` text to detect "Easily apply" (the inner `td` / `.job_seen_beacon` doesn't contain it). Return compact rows (output truncates near 1000 chars).
- **Ignore hidden or fake duplicate cards** (patterned ids like `a1b2c3d4e5f67890`): act only on visible elements with a real size.
- Same-origin `fetch('/viewjob?jk=…')` returns 403. Read the JD by clicking the card and reading `.jobsearch-RightPane` innerText after ~3.5 s, or open `/viewjob?jk=…` and read `document.body.innerText` (the JD follows "Full job description"). "This job has expired on Indeed" = expired.
- A Cloudflare "Verify you are human" page (title "Just a moment...") is a CAPTCHA: stop, list it, continue other boards in a new tab.
- Non-"Easily apply" fits → `External`.

## Apply (smartapply)

- The first "Apply now" click after a page load often doesn't register: wait, re-find, click again.
- Some jobs jump straight to review: wait up to ~25 s for "Preparing review". "We are having trouble loading your application preview" → **Try again** and wait.
- Resume step: the profile resume is pre-selected; click the one visible "Continue".
- Question pages: Indeed pre-fills "previous responses" that are often wrong. Check every pre-filled field against the bank. Set React-controlled inputs with the native value setter plus `input`/`change` events. Pick radios by clicking their `<label>`; if that fails, `find` the radio itself. Checkbox groups are multi-select. "Select an option" dropdowns are `[role=combobox]` buttons opening `[role=option]` items.
- Date fields usually want DD/MM/YYYY. A field rejecting text with "Answer must be a valid number" is numeric.
- "You don't meet these employer requirements" → skip; never "Apply anyway".
- Demographic / self-identification pages → stop-and-skip rule. Leave "Get email updates" unticked.

## Confirm

"Your application has been submitted!"
