# Indeed (`in.indeed.com`): connector `indeed`

Usually 0–2 fits: at most 3 searches, then move on. Read and record only: VEYRO never applies on Indeed (its terms ban automating Indeed Apply).

## Search

- URL: `/jobs?q=<kw>&l=<City>&fromage=7` (`l=Remote` for India-remote roles). The "Easily apply" `sc=` filter returns **zero** results: don't use it.
- Read cards with JS: `a[data-jk]`. Use the card's enclosing `<li>` text to detect "Easily apply" (the inner `td` / `.job_seen_beacon` doesn't contain it). Return compact rows (output truncates near 1000 chars).
- **Ignore hidden or fake duplicate cards** (patterned ids like `a1b2c3d4e5f67890`): act only on visible elements with a real size.
- Same-origin `fetch('/viewjob?jk=…')` returns 403. Read the JD by clicking the card and reading `.jobsearch-RightPane` innerText after ~3.5 s, or open `/viewjob?jk=…` and read `document.body.innerText` (the JD follows "Full job description"). "This job has expired on Indeed" = expired.
- A Cloudflare "Verify you are human" page (title "Just a moment...") is a CAPTCHA: stop, list it, continue other boards in a new tab.
- Every fit → record it; with a company apply link, as `External`.

## Apply: never on Indeed

Indeed's terms prohibit automating Indeed Apply, so VEYRO doesn't apply here. Record each fit
with `record`, with the company's own apply link where the posting has one (`External`), and
the company-ATS pass applies on the company's site.
