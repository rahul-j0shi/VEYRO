# YC Work at a Startup (`workatastartup.com`): connector `yc`

Founder-read applications to YC companies. Hundreds of fit roles are already in the
DB from the YC harvest. **Newest first:** Refresh YC (code) before applying, then work the queue in its order
(it is sorted by posting date). Work at a Startup allows 5 applications a week; spend them on the freshest fits:

```bash
node bin/veyro.mjs queue --connector yc --limit 20
node bin/veyro.mjs queue --connector yc --region india
```

- Sign-in: `workatastartup.com` with the user's YC account. Signed out → report and move on.
- The queue is already screened to the experience band (YC states only a minimum).
- Open each queued job from its `url` (the ycombinator.com job page). Re-read the JD: YC JDs change, and roles close. "This job is no longer accepting applications" / a 404 → record `SKIP` with note `closed`.
- The **Apply** button goes to Work at a Startup. The application is a short note to the founder, read with the profile. Write it by `.claude/skills/veyro-apply/references/writing.md`: company detail from the YC page (one-liner, batch, founders, launches), the JD's top need, the user's evidence, then the three links. Address the founder by first name when the page shows one.
- **YC's "Your qualifications may not match this job" banner is advisory, never a skip reason.** It compares the profile's years and location with the role. The Apply button still works: judge the role yourself and apply unless the chance is truly zero.
- Some companies ask screening questions: answer from the bank; uncovered → `NeedsInput`.
- The founder is usually in the DB (`people` table) for a later follow-up by `/veyro-reachout`; don't message them from here.

Confirm: the job shows "Applied" / the message appears in the conversation thread.
