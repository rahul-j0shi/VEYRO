# YC Work at a Startup (`workatastartup.com`): connector `yc`

Founder-read applications to YC companies. Hundreds of fit roles are already in the
DB from the YC harvest; start from the queue, not from search:

```bash
node bin/veyro.mjs queue --connector yc --limit 20
node bin/veyro.mjs queue --connector yc --region india
```

- Sign-in: `workatastartup.com` with Rahul's YC account. Signed out → report and move on.
- The queue is already screened to the 2–3 year band (YC states a minimum: "1+", "3+", "any" are in; "4+", "5+" are out).
- Open each queued job from its `url` (the ycombinator.com job page). Re-read the JD (Step 1): YC JDs change, and roles close. "This job is no longer accepting applications" / a 404 → record `SKIP` with note `closed`.
- The **Apply** button goes to Work at a Startup. The application is a short note to the founder, sent with the profile (and the resume on it):
  - Write 3–5 sentences in Rahul's voice (`profile/writing-samples/`, direct, no filler): one specific line about the company from its YC page, then the matching proof from the answer bank (Tailspin for backend / product roles, CMS Ops Buddy for AI roles), then notice + early-join.
  - Facts only from cv.md / article-digest.md.
- **YC's "Your qualifications may not match this job" banner is advisory, never a skip reason.** It compares the profile's 2 years / location with the role (a 3+ role trips it). The Apply button still works: if the role passes Step 1 (band overlaps 2–3, so 3+ is in; stack mostly matches), apply.
- Some companies ask screening questions: answer from the bank; uncovered → `NeedsInput`.
- The founder is usually in the DB (`people` table) for a later follow-up by `/veyro-reachout`; don't message them from here.

Confirm: the job shows "Applied" / the message appears in the conversation thread.
