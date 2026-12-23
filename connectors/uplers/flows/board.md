# Uplers (`platform.uplers.com/talent`): connector `uplers`

> 2026-12-13: `talent.uplers.com` redirects to the employer site; the talent side (sign-up, sign-in, jobs) is `platform.uplers.com/talent`.

Remote roles at global companies for India-based engineers.

- Sign-in: the user's Uplers talent account (the profile, resume and skills live there); signed out → ask / report.
- Uplers may require a profile test or a vetting step before applying: if a job needs a test, record it `SKIP`
  with note `needs Uplers test` and list it for the user; never take a test on their behalf.
- **Apply** / **Interested** submits with the Uplers profile. Answer screening questions from the answer bank.
- Confirm: after the sheet's final APPLY NOW the page shows **"Application Submitted Successfully"**.

Learned on the first run (2026-12-15):
- Profile lives at `/talent/manage-preferences`. Without a resume the site keeps showing a "Tell Us About Your Career" nag modal and won't save; once complete the header button reads "Update Profile".
- Filters work as URL params: `/talent/all-opportunities?experience=<band min>%2C<band max>&job_posted_date=7days` (the Experience filter also takes a custom From/To range).
- The list loads more cards as it scrolls: scroll to the end before running the card script. Many results are non-tech; the card screen drops them.
- Open a job by its `url` or by clicking its card; `veyroText(1..4)` then reads the detail pane (salary, years, shift, full JD).
- Detail-pane **APPLY NOW** opens a side sheet pre-filled from the profile (resume, experience, CTC, location, notice) plus 1-3 yes/no questions (hybrid office travel, shift timing). Run `claim` before the sheet's own **APPLY NOW**. A "Notice period required … 30 Days" warning is informational: keep the notice the profile states.
