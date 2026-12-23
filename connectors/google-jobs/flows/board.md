# Google Jobs (search aggregator): connector `google-jobs`, list only

Google's job search aggregates postings from every board and career site. Use it to **find**, never to apply.

- Open `https://www.google.com/search?q=<keywords>+jobs+<city>&ibp=htl;jobs` (e.g. "data engineer jobs bengaluru",
  "AI engineer jobs remote india", "backend engineer <band> years <city>"). Filter **Date posted** → past week.
- Each result lists "Apply on <site>" links. Prefer the employer's own careers page / ATS link; aggregator-only
  results (Naukri, LinkedIn, Indeed copies) belong to those boards' passes.
- Confirm each find on the employer's site (CLAUDE.md: aggregators are unconfirmed until the employer lists it),
  then record it: `veyro record listings` with the **employer URL** and the board's connector (`ats` for
  Greenhouse / Lever / Ashby / Workable / ..., or the board's id), status `fit` / `skip` with the reason.
- Nothing is submitted from Google. The ATS pass and the board passes apply to what you recorded.
