# We Work Remotely

Connector `weworkremotely` · kind: board · status: **beta**

| Flow | Does | How |
|---|---|---|
| `find` | job openings, newest first | code: the engine's `weworkremotely` provider over a public feed |

Remote programming jobs from We Work Remotely's public RSS feeds.

Each fetch reads at most `fetch.pages-per-run` pages and stores only what's new since the
last one (a cursor per board). New jobs then go through the same screen, score and triage as
every board, and at most `fetch.per-run` of them go on to triage.

No sign-in, no browser. Jobs here have no in-platform apply: the company-site pass
(`connectors/ats/flows/apply.md`) applies where the posting links to a supported ATS.
Turn it off in Settings → Connectors, or `veyro connectors off weworkremotely`.
