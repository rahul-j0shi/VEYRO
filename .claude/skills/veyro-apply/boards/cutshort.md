# Cutshort (`cutshort.io/profile/all-jobs`): connector `cutshort`

In-platform apply that messages the recruiter.

**Board preferences first:** `node bin/veyro.mjs board get cutshort`. Rahul set Cutshort to `min_lpa: 10` and `apply_all: true` (2026-12-13): apply to **every related role** (backend, data, AI/ML, full-stack, software engineer) whose years overlap the band and whose pay cap is at least 10 LPA. Skip only off-stack roles (C++, Go-first, DevOps, frontend-only, mobile) and out-of-band years. Never claim Node/React/Go strength in the message.

- Toggle **Profile matcher** ON for relevant jobs, and OFF with a **Skills** filter ("Python", "Data Engineering", "LLM") for a wider set. The list lives in an inner scrollable `div`: set its `scrollTop` to load more (~5 cards per load).
- Card text: `Title at Company Posted by … Apply now … City N - M yrs ₹xL - ₹yL / yr skills JD…`. Keep `N - M yrs` ranges that overlap 2–3; skip salary caps below `compensation.minimum_lpa`.
- **Apply now** opens a dialog: recruiter name, a **message box**, the pre-attached profile resume, and a "Follow <Company>" checkbox (leave **unticked**). Type a 2–3 sentence message from the answer bank's summary, picked for the role (lead with Tailspin or CMS Ops Buddy, per the bank; mention notice and early-join), then **Send**.

Confirm: the card's button becomes "View conversation".
