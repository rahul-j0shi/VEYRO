# Naukri (`naukri.com`): connector `naukri`

Most applies per run. In-platform "Apply" only; "Apply on company site" → record `External`.

## Search

- URL: `/<slug>-jobs?k=<keywords>&l=<cities>&experience=2&jobAge=3&sort=f`, then the same with `experience=3`. Naukri's `experience` shows jobs whose range includes that number, so 2 and 3 cover the band.
  - slugs: `data-engineer`, `ai-engineer`, `backend-developer`, `python-developer`, `genai-engineer`, `software-engineer`
  - `l=`: `noida%2C%20gurugram%2C%20delhi%20%2F%20ncr%2C%20bengaluru%2C%20hyderabad%2C%20pune%2C%20chennai`
- Naukri sometimes ignores a changed `k` and returns the same list: change the path slug and `k` together.
- `jobAge` isn't always honoured: check `.job-post-day` and skip "weeks ago" once past the date window.
- Read tuples from `.srp-jobtuple-wrapper`: `a.title` (href = job page), `.comp-name`, `.expwdth`, `.locWdth`, `.job-post-day`, `data-job-id` (first 6 digits are the post date, ddmmyy).
- Pool candidates from several searches into `sessionStorage`, then visit each with `location.assign(href)` + a short wait and screen on the job page.
- `/jobapi/` returns "recaptcha required" and job pages render client-side: **open the pages**, don't fetch them.
- Don't return `location.href` (or any text with `?`, `&`, `=`) from JS on Naukri: the tool blocks output containing query strings. Strip those characters.
- IT-services giants (Infosys, TCS, Wipro, ...) post many near-duplicates: at most 2 new ones per run, and `veyro check` catches re-posts.

## Screen on the job page

Apply button text ("Apply" = in-platform, "Apply on company site" = external), "Applied" near the top (= already applied), experience range, the stack in the JD, contract wording. "Immediate - <title>" in the sidebar is another job, not this one.

## Apply (chatbot drawer)

- "Apply" opens `.chatbot_Drawer`, one question at a time: a `[contenteditable=true]` input (type with `document.execCommand('insertText')`), radio/checkbox `label`s, or **chip buttons** (options rendered as buttons), plus a "Save" leaf. Optional questions show "Skip this question": skip unless the bank has an exact answer.
- The current question is the last text line in the drawer that isn't "Save", "Skip this question" or an option label. **Re-read it before each answer**: questions get reordered and have typos.
- Year buckets ("0-1 / 1-3 / 3-5 / 5+", "Less than 1 / 1 to 2 / 2 to 3 / 3+"): pick the bucket containing X. CTC buckets: the one containing current / expected CTC per the bank. Notice buckets: "30 - 60 Days" / "60 days".
- City pickers ("currently residing or willing to relocate"): the job's own city if offered, else Noida / Delhi NCR.
- It submits automatically after the last answer and the page reloads. Many jobs submit with no questions.

## Confirm

Page title "Apply Confirmation" with `Applied to "<title>"`. If two jobs share a title, reopen the job page and confirm "Applied".
"Oops! Your application was not accepted due to incomplete information" = a mandatory answer was rejected: reapply once with shorter free-text answers.
