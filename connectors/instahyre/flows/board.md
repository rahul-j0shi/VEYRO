# Instahyre (`instahyre.com/candidate/opportunities/`): connector `instahyre`

Second-best yield (one run: 20 fits). In-platform one-click apply.

- **Recommended jobs** tab (~25) first, then **search**: type a skill in "Enter skills or title" ("Data Engineer", "Python", "GenAI", "AWS"), click the suggestion, then **Search**. URL params are **not honoured** on reload: drive the UI. Drag the **Experience Level** slider to the experience band (cuts results sharply); results are 30 per page with "Next »".
- Cards: find buttons whose text is "View job »"; each card's text is `Company - Title City(ies) Founded in … employees … skills`. Each card has two such buttons: dedupe by heading.
- "View job" opens a modal with `Title Company City N-M Years Recruiter` above "Job Description". Find the modal as the ancestor of the visible **Apply** button that contains "Job Description". Close it with `.application-modal-close`.
- **Apply** submits immediately (no questions). A "Follow us on social profile / move your application to the top" popup may appear: click "No thanks, I want to continue as non-premium". Never follow or go premium.
- Many posts come via staffing firms: fine when the client and JD are named.
- JS helpers get wiped when the page re-renders: keep them in `sessionStorage` and `eval` them again.

Confirm: the job's button turns to "Applied" (the "Applied jobs N" counter lags; the Applied tab's "Showing 1 - 30 out of N jobs" is accurate).
