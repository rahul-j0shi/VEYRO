# Cutshort (`cutshort.io/profile/all-jobs`): connector `cutshort`

In-platform apply that messages the recruiter. Usually 1–3 fits: a few searches at most.

- Toggle **Profile matcher** ON for relevant jobs, and OFF with a **Skills** filter ("Python", "Data Engineering", "LLM") for a wider set. The list lives in an inner scrollable `div`: set its `scrollTop` to load more (~5 cards per load).
- Card text: `Title at Company Posted by … Apply now … City N - M yrs ₹xL - ₹yL / yr skills JD…`. Keep `N - M yrs` ranges that overlap 2–3; skip salary caps below `compensation.minimum_lpa`.
- **Apply now** opens a dialog: recruiter name, a **message box**, the pre-attached profile resume, and a "Follow <Company>" checkbox (leave **unticked**). Type a 2–3 sentence message from the answer bank's summary, picked for the role (lead with Tailspin or CMS Ops Buddy, per the bank; mention notice and early-join), then **Send**.

Confirm: the card's button becomes "View conversation".
