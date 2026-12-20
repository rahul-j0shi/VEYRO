# Shine (`shine.com`): connector `shine`

One-click apply. Low yield: a few searches at most.

- Search URLs: `/job-search/data-engineer-jobs`, `/job-search/ai-engineer-jobs`, `/job-search/python-developer-jobs-in-noida` (also `-gurgaon`, `-delhi`, `-bangalore`, `-hyderabad`, `-pune`), `/job-search/backend-developer-jobs`. Pages are server-rendered: `fetch()` + `DOMParser`; job links `a[href^="/jobs/"]` (`/jobs/<slug>/<company>/<id>`). Card text: `Company <age> ago Title N to M Yrs salary cities Required: skills`. Keep `N to M Yrs` ranges that overlap 2–3.
- **Most listings are recruitment-agency spam** (generic JDs, 5+ cities, a person's name as the company, absurd salary ranges): skip under the no-named-client rule.
- **Apply** → "Make sure the recruiter has your correct details" → **Yes, my details are correct** → "Are you sure your details are up to date?" → **Yes, I'm sure** → "Application submitted!" → **Done**.
- If Shine says the profile was last updated months ago, remind the user to refresh it.

Confirm: the "Application submitted!" dialog.
