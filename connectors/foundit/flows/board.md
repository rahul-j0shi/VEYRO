# Foundit (`foundit.in`, formerly Monster India): connector `foundit`

**Untested playbook**: written from the board's public layout, not from a real run. After the
first run, add every quirk you hit to this file (selectors, confirmation text, popups).

- Sign-in: `foundit.in` with the user's account; signed out → `veyro ask` (action) in a UI run, else report and move on.
- Search: `/srp/results?query=<kw>&locations=<city>&experienceRanges=2~3` (if the URL filters are ignored, use the
  on-page **Experience** filter set to the experience band and the **Freshness** filter set to last 7 days).
  Keywords as in `.claude/skills/veyro-apply/SKILL.md` Step 2.
- Cards show title, company, `N - M Yrs`, location and an **Apply** / **Quick Apply** button. Keep `N - M Yrs` ranges
  that overlap 2–3. Record every card with `veyro record listings`.
- Open the job page and read the JD (Step 1). "Apply on company website" → record `External`.
- **Apply / Quick Apply** submits with the profile resume; some jobs open a short questionnaire: answer from the
  answer bank, uncovered → ask / NeedsInput.
- Confirm: the button turns to "Applied" (or an "Application sent" toast). Write down the exact text here once seen.
