---
name: veyro-resume
description: "Build, update, check and export the user's resume variants (any number, e.g. data-ai, backend), pick the right one for a JD, and keep each job board's profile resume in sync. Use when Rahul asks for his resume/CV, wants a bullet or skill changed, wants a PDF for an application or email, or asks which resume a job should get. Never writes a per-JD resume."
---

# VEYRO resumes

A few fixed variants, rendered once, reused everywhere: one per real target role. This replaces career-ops's
per-JD CV generation, which was the biggest token cost.

| File | Purpose |
|---|---|
| `profile/cv.md` | the master CV: every fact a variant may use |
| `profile/resume/<slug>.md` | one file per variant (e.g. `data-ai.md`, `backend.md`) |
| `profile/data/templates/cv-template.*.html` | the HTML template (ATS 99/100) |

A variant is `cv.md` reordered and reframed for one target, plus front matter:
`slug`, `label`, `title` (the line under the name), `default`, and what the matcher reads:
`keywords`, `roles` (target titles), `skills` (default: the Technical Skills section) and
`industries` (optional, matched against the company). Projects use `**URL:**`, `**Badge:**`,
`**Tech:**` lines and one description paragraph.

## Commands

```bash
node bin/veyro.mjs resume build             # all variants: HTML, PDF (1 page), ATS score -> DB
node bin/veyro.mjs resume list              # slugs, ATS scores, sizes
node bin/veyro.mjs resume export [slug]     # writes exports/Rahul-Joshi-Resume-<Label>.pdf, prints the path
node bin/veyro.mjs resume pick --url <job url>      # or --listing <id> / --jd-file <file>; prints the pick, a score per variant and the reasons
node bin/veyro.mjs resume boards            # which board holds which variant, and whether it's stale
node bin/veyro.mjs resume synced <board> <slug> [--file <name on the board>]
```

## Changing a variant

1. Edit the variant file. **Facts only from `profile/cv.md` and `profile/article-digest.md`**: reorder, merge, shorten and reframe, never add a skill, metric, title or project they don't contain, and nothing in `profile/config/cv-facts.json` `forbidden_phrases`. A new fact goes into `cv.md` first, and only when Rahul states it.
2. Follow `profile/modes/_profile.md` → "Lead Stories": summaries don't lead with Enveu Flow or the medallion pipelines; Tailspin leads for backend / product roles, CMS Ops Buddy for AI roles.
3. `resume build`. It must stay **1 page** and keep the ATS score (99 today; below 90 is a regression: read the issues and fix the markdown, never the template).
4. If the PDF changed, `resume boards` shows which boards now carry a stale copy (see below).
5. A new variant is a new file with its own `slug`: one per real target, not one per JD.

## Keeping boards in sync

Boards apply with the resume on Rahul's profile. After a build, for each board that
`resume boards` lists as stale or never synced:

1. `resume export <slug>` for the variant that board should carry (default `data-ai`; Naukri, Hirist and Shine skew backend-heavy, so `backend` there unless Rahul says otherwise).
2. Upload it on the board's profile page. Claude in Chrome can't attach files reliably: ask Rahul to upload the printed path (one minute per board), or use the Playwright MCP `browser_file_upload` where the board needs no login.
3. `resume synced <board> <slug> --file <filename>` once it's there.

## Per application

- Boards: nothing to do (profile resume).
- Company ATS forms and emails: `resume pick` → `resume export <slug>` → upload or attach that file. Pass the pick's first reason to `claim` as `resume_reason`, so the application shows why that variant went.
- A close call (the pick's `margin` is small) can be settled by a small model: `resume pick --ai`, or `resumes.ai-tiebreak: true` in `veyro.config.yml`.
- Never generate a one-off resume for a JD. When a JD needs emphasis no variant has, tell Rahul and suggest a variant change instead.
