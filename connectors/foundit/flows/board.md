# Foundit (`foundit.in`, formerly Monster India): connector `foundit`

**Untested playbook**: written from the board's public layout, not from a real run. After the
first run, add every quirk you hit to this file (selectors, confirmation text, popups).

- Sign-in: `foundit.in` with the user's account; signed out → `veyro ask` (action) in a UI run, else report and move on.
- Search: `/srp/results?query=<kw>&locations=<city>&experienceRanges=<band min>~<band max>` (if the URL filters are ignored, use the
  on-page **Experience** filter set to the experience band and the **Freshness** filter set to last 7 days).
  Keywords: the brief's search terms.
- Cards show title, company, `N - M Yrs`, location and an **Apply** / **Quick Apply** button.
  Screen them with `veyro cards foundit`.
- Open the job page and read the JD. "Apply on company website" → record `External`.
- **Apply / Quick Apply** submits with the profile resume; some jobs open a short questionnaire: answer from the
  answer bank, uncovered → ask / NeedsInput.
- Confirm: the button turns to "Applied" (or an "Application sent" toast). Write down the exact text here once seen.
