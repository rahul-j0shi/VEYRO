---
name: veyro-interview
description: "Interview prep for Rahul: company-specific prep docs, a time-blocked plan, practice questions with feedback, red-flag checks on the employer, and a debrief after the interview that updates the tracker and the story bank. Use when Rahul has an interview coming up, wants to practice, or just finished one."
---

# VEYRO interview

Built on upstream's interview prompts; VEYRO supplies the data and stores the results.

| Rahul wants | Follow |
|---|---|
| a prep doc for a company / role | `vendor/upstream/modes/interview-prep.md` |
| a time-blocked plan until the date | `vendor/upstream/modes/interview/plan.md` |
| practice, one question at a time | `vendor/upstream/modes/interview/practice.md` |
| a debrief after the interview | `vendor/upstream/modes/interview/debrief.md` |
| red flags before joining | `vendor/upstream/modes/interview-redflag.md` |

**Inputs:** the application (`node bin/veyro.mjs apps --company "<Company>"`), its JD and
report (`node bin/veyro.mjs doc list --application <id>`, `doc get <id>`), the company
research if any, `profile/cv.md`, `profile/article-digest.md`, `profile/stories/story-bank.md`.

**Rules:**
- Stories and numbers come from `cv.md` / `article-digest.md`. A figure only in the story bank is unverified: present it as narrative or ask Rahul (confirm / correct / narrative-only / don't know).
- Lead with Tailspin for system-design and backend loops, CMS Ops Buddy for AI loops (`profile/modes/_profile.md`).
- JD terms to prepare: `node vendor/upstream/interview-jd-terms.mjs`; panelist roles: `node vendor/upstream/panelist-roles.mjs`; calendar file: `node vendor/upstream/ics-interview.mjs`.

**Store and update:**
- Prep docs and debriefs: `node bin/veyro.mjs doc put --kind other --title "interview-<company>-<round>.md" --file <file> --application <id>`.
- The tracker: `node bin/veyro.mjs set-status <application id> Interview "<round, date>"`, later `Offer` / `Rejected`.
- New STAR stories go into `profile/stories/story-bank.md` in its block format, with a `**Provenance:**` line only when Rahul confirms the figures.
