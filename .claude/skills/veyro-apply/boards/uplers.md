# Uplers (`platform.uplers.com/talent`): connector `uplers`

> 2026-12-13: `talent.uplers.com` redirects to the employer site; the talent side (sign-up, sign-in, jobs) is `platform.uplers.com/talent`.

Remote roles at global companies for India-based engineers. **Untested playbook**: add quirks after the first run.

- Sign-in: Rahul's Uplers talent account (the profile, resume and skills live there); signed out → ask / report.
- Open **Jobs** / **Opportunities**; filter to Data, AI/ML and Backend roles and experience 2–3 years where the
  filter exists. Cards state required years and the stack.
- Uplers may require a profile test or a vetting step before applying: if a job needs a test, record it `SKIP`
  with note `needs Uplers test` and list it for Rahul; never take a test on his behalf.
- **Apply** / **Interested** submits with the Uplers profile. Answer screening questions from the answer bank.
- Record every card with `veyro record listings` (connector `uplers`).
- Confirm: after the sheet's final APPLY NOW the page shows **"Application Submitted Successfully"**.

Learned on the first run (2026-12-15):
- Profile lives at `/talent/manage-preferences`. Without a resume the site keeps showing a "Tell Us About Your Career" nag modal and won't save; once complete the header button reads "Update Profile".
- Filters work as URL params: `all-opportunities?experience=2%2C3&job_posted_date=7days` (the Experience filter also takes a custom From/To range).
- Job ids encode the post date: `HR091226143513` = posted 09-12-26. Use it to order newest first. Old ids `HR11797…` don't follow this.
- Cards: `.jobCard`, title `.main h6` (the first `h6` can be the logo initials), company `.companyName`, years/location `.jobAttribs li`, id from `#skills_<id>`. Clicking a card loads `.jobDetailSection` (salary, years, shift, full JD).
- Many results are non-tech (admin, ops, sales, support); screen on title first.
- Detail-pane **APPLY NOW** opens a side sheet pre-filled from the profile (resume, experience, CTC, location, notice) plus 1-3 yes/no questions (hybrid office travel, shift timing). Run `claim` before the sheet's own **APPLY NOW**. A "Notice period required … 30 Days" warning is informational; keep the truthful 60 days.
