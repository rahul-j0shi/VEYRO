---
name: veyro-interview
description: "Interview prep for the user: company-specific prep docs, a time-blocked plan, practice questions with feedback, red-flag checks on the employer, and a debrief after the interview that updates the tracker and the story bank. Use when the user has an interview coming up, wants to practice, or just finished one."
---

# VEYRO interview

Built on career-ops's interview prompts; VEYRO supplies the data and stores the results.

| The user wants | Follow |
|---|---|
| a prep doc for a company / role | `vendor/career-ops/modes/interview-prep.md` |
| a time-blocked plan until the date | `vendor/career-ops/modes/interview/plan.md` |
| practice, one question at a time | `vendor/career-ops/modes/interview/practice.md` |
| a debrief after the interview | `vendor/career-ops/modes/interview/debrief.md` |
| red flags before joining | `vendor/career-ops/modes/interview-redflag.md` |

**Inputs:** the application (`node bin/veyro.mjs apps --company "<Company>"`), its JD and
report (`node bin/veyro.mjs doc list --application <id>`, `doc get <id>`), the company
research if any, `profile/cv.md`, `profile/article-digest.md`, `profile/stories/story-bank.md`.

**Rules:**
- Stories and numbers come from `cv.md` / `article-digest.md`. A figure only in the story bank is unverified: present it as narrative or ask the user (confirm / correct / narrative-only / don't know).
- Lead with the stories `profile/modes/_profile.md` → "Lead Stories" names for that kind of loop (system design, backend, AI).
- JD terms to prepare: `node vendor/career-ops/interview-jd-terms.mjs`; panelist roles: `node vendor/career-ops/panelist-roles.mjs`; calendar file: `node vendor/career-ops/ics-interview.mjs`.

**Store and update:**
- Prep docs and debriefs: `node bin/veyro.mjs doc put --kind other --title "interview-<company>-<round>.md" --file <file> --application <id>`.
- The tracker: `node bin/veyro.mjs set-status <application id> Interview "<round, date>"`, later `Offer` / `Rejected`.
- New STAR stories go into `profile/stories/story-bank.md` in its block format, with a `**Provenance:**` line only when the user confirms the figures.
