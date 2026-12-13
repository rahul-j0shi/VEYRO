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
- The **Apply** button goes to Work at a Startup. The application is a short note to the founder, read with the profile. Founders skim dozens; the note's job is to earn a reply. Before writing, read three things, in this order:
  1. **The company:** its YC page (one-liner, batch, founders, what they launched or announced recently, who the users are). Pick ONE concrete, specific detail you can react to. Not "your mission" or "exactly the problem I like": a product fact, a customer, a number, a technical choice.
  2. **The job:** the JD's top one or two needs: what this hire must own in the first months.
  3. **Rahul:** the ONE proof point that best answers those needs (cv.md / article-digest.md only): CMS Ops Buddy (Bedrock agent, 20+ tenants) for AI roles; medallion pipelines at ~12M events/day for data roles; Enveu Flow engine on Kafka/Redis or the Axis360 backend for backend roles; **Tailspin with its live link `tailspin.rjoshi.fyi`** for founding / product / systems roles (a live thing they can click beats any adjective).
- Write the note: 3–4 sentences, ≤ 90 words, in Rahul's voice (`profile/writing-samples/`: direct, plain, no filler, no flattery):
  - line 1: the specific company detail and why it caught his attention (one sentence);
  - line 2: the proof point, with a number or a link, tied to their need;
  - line 3: one sentence on fit (2+ years, backend/data/AI, owns things end to end);
  - close: a short ask ("Happy to walk you through it on a call.").
  - Leave out notice period and relocation unless the JD raises them; the profile carries those. Never invent a fact about the company or Rahul; if the page gives nothing specific, lead with the JD's need instead.
- **YC's "Your qualifications may not match this job" banner is advisory, never a skip reason.** It compares the profile's 2 years / location with the role (a 3+ role trips it). The Apply button still works: judge it yourself with Step 1 and apply unless the chance is truly zero.
- Some companies ask screening questions: answer from the bank; uncovered → `NeedsInput`.
- The founder is usually in the DB (`people` table) for a later follow-up by `/veyro-reachout`; don't message them from here.

Confirm: the job shows "Applied" / the message appears in the conversation thread.
