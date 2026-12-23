# LinkedIn hiring posts (`linkedin.com/search/results/content/`): leads only

Recruiters post "We're hiring … share your resume at <email>" or "… DM me". This
pass **collects leads** for `/veyro-reachout` (`.claude/skills/veyro-apply/SKILL.md`, **Leads**). It never comments,
likes, reacts, reposts, messages or connects.

## Search

- URL: `/search/results/content/?keywords=<query>&datePosted=%22past-week%22&sortBy=%22date_posted%22` (`%22past-24h%22` for a daily run). Results = the Posts tab, "Latest".
- Queries (run all; each returns ~15–20 posts):
  1. `"share your resume" data engineer`
  2. `"send your CV" AI engineer`
  3. `hiring "backend engineer" python resume`
  4. `hiring "GenAI engineer" OR "LLM engineer" email`
  5. `hiring data engineer AWS "share your CV"`
  6. `hiring "AI engineer" bangalore resume`
  7. `hiring backend developer noida OR gurugram resume`
  8. `hiring "founding engineer" india`
  9. `hiring "AI engineer" "DM me"`, `hiring data engineer "inbox me"` (DM leads; most results are job-seekers' own posts, read carefully)
  10. `hiring remote "AI engineer" india`, `remote data engineer hiring india "referral"`
- Don't use long city `OR` lists: they match unrelated posts. Post search has **no location filter**; filter by the post text.

## Load and read

- Results load ~3 at a time behind **"Load more"**: click it 5–6 times (scroll to bottom, wait ~2 s each). Then click every "…more" so the full post text (and the email) is visible. Posts are separated by the text "Feed post" in `main` innerText.
- Per post extract: first email (ignore linkedin.com addresses), author name, connection degree ("• 1st" / "• 2nd" / "• 3rd+"; a "Follow" button instead of a degree = not connected), author profile link (`a[href*="/in/"]`), role, experience, cities / remote / country, and the DM-ask wording ("DM me", "message me", "inbox me", "ping me", "reach out to me") **in the post body**, not the author's headline. Dedupe by email / profile across queries in `sessionStorage`.
- Judge the post by **What fits** in `.claude/skills/veyro-apply/SKILL.md`. Most posts with emails don't fit (one run: 93 posts, 6 fits): wrong years, freshers, training programs, US visa / C2C roles, recruiter self-posts, non-tech.

## Route

- Has an email → `email_application` lead (`email_referral` if the role is remote / abroad).
- No email but a DM ask → `connect_note` lead with the author's profile URL.
- Only an apply link → record the job `External`.
- Only "comment interested" → skip.
- Lead quality: company / HR domains first; recruiter domains when the post has a concrete JD; Gmail/Yahoo only with a specific JD (note "low confidence" in `notes`).
