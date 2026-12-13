# Cutshort (`cutshort.io/profile/all-jobs`): connector `cutshort`

In-platform apply that messages the recruiter.

**Board preferences first:** `node bin/veyro.mjs board get cutshort`. Rahul set Cutshort to `min_lpa: 10` and `apply_all: true` (2026-12-13): apply to **every related role** (backend, data, AI/ML, full-stack, software engineer) whose years overlap the band and whose pay cap is at least 10 LPA. Skip only off-stack roles (C++, Go-first, DevOps, frontend-only, mobile) and out-of-band years. Never claim Node/React/Go strength in the message. Minimum expected salary on Cutshort is **10 LPA** (answer bank), not the global 15.

- Toggle **Profile matcher** ON for relevant jobs, and OFF with a **Skills** filter ("Python", "Data Engineering", "LLM") for a wider set. The list lives in an inner scrollable `div`: set its `scrollTop` to load more (~5 cards per load).
- Card text: `Title at Company Posted by … Apply now … City N - M yrs ₹xL - ₹yL / yr skills JD…`. Keep `N - M yrs` ranges that overlap 2–3; skip salary caps below `compensation.minimum_lpa`.
- **Apply now** opens a dialog: recruiter name, a **message box**, the pre-attached profile resume, and a "Follow <Company>" checkbox (leave **unticked**). Type a 2–3 sentence message from the answer bank's summary, picked for the role (lead with Tailspin or CMS Ops Buddy, per the bank; mention notice and early-join), then **Send**.

Confirm: the card's button becomes "View conversation".

## After Send: the questionnaire (required, every application)

Sending the message is not the end. A few seconds later Cutshort's assistant (Voila) posts a short
**questionnaire** in the conversation (`/profile/candidate-conversations`), and candidates who answer it
are much likelier to move forward. Answer it for every application, in the same run:

1. Open Messages → the conversation for the job ("Applied, awaiting decision"; "Show N more" for older ones).
   If no questionnaire has arrived yet, come back to it at the end of the run.
2. Answer each multiple-choice question from the answer bank / `veyro me`:
   - **Location**: "Any of the above" if offered; Noida / Delhi NCR / remote → "I am currently in this location and okay with it"; any other city → "I am not in this location but can relocate".
   - **Notice period** → "60 days". **"Offer today, how soon can you join?"** → "Within 31-60 days".
   - **"This job offers ₹x - ₹y. Does this work for you?"** → "Yes, this works" (only roles at or above the Cutshort floor reach this step).
   - **Years of Python** → "2-3 years". **Years of Go** → "Not much". **Docker/Kubernetes** (free text) → "Yes, Docker (with GitHub Actions for CI/CD)"; never claim Kubernetes.
   - Anything else with no answer-bank row: stop and ask Rahul with `veyro ask`. Never guess a number about him.
   - When a question repeats its options (Python and Go both offer "2-3 years"), click the option inside that question's own block.
3. Click **Submit**, then **Yes** on "Responses cannot be changed after submission. Are you sure?". Wait for
   "Questionnaire submitted!". The Submit button can take a moment to enable after the last click.
4. Record the answers on the application (`veyro confirm` notes, or `record application` for one already confirmed).
