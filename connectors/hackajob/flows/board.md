# hackajob (`user.hackajob.com`): connector `hackajob`

Reverse marketplace: companies invite the user, and some roles apply in-platform.

- **Apply** page (`/apply`) lists "Active Matches". Filter **HOW YOU APPLY → "Without leaving hackajob"** for in-platform roles; "On the company's site" ones → `External`. **Requests** (`/requests`) holds direct interview invitations: report any new ones.
- **Company limits**: cards say e.g. "<Company> allows 1 application every 10 days"; after applying, that company's other matches are "hidden until <date>". Pick the **single best-fitting** role per limited company and say which in the report.
- Flow: **View Role** (`/apply/<uuid>`; the left panel shows an AI fit summary) → **Apply for job** → confirm "Is this your <Company> pick?" → **Yes, apply for this role** → step 1 "Attach your CV": **Use my current CV** → **Next** → step 2 is the company's own form in a dialog (Workday-style):
  - Type-ahead fields ("Start typing for suggestions"): click, type the answer, then click the suggestion that appears.
  - Date pickers: open, click the month/year header, choose year, month, then a day (current job start from `veyro me`; today for "To" when there's no "currently work here" box).
  - Pre-filled: name, city, phone, country. Address line 1 and postal code are `ASK` values: if required and still `ASK`, record `NeedsInput`.
  - The required "I accept" consent is the user's (`NeedsConsent`).
- A feedback survey popup ("What, if anything, is stopping you…") may cover the page: close it with its X.

Confirm: "Your application has been submitted", or the company's other roles show "hidden until …".
