# RemoteOK

Connector `remoteok` · kind: board · status: **beta**

| Flow | Does | How |
|---|---|---|
| `find` | job openings, newest first | code: the engine's `remoteok` provider over a public feed |

Remote jobs from RemoteOK's public JSON feed (remoteok.com/api). Its terms ask API users to link back to RemoteOK and mention it as the source; listings keep their RemoteOK URL.

Each fetch reads at most `fetch.pages-per-run` pages and stores only what's new since the
last one (a cursor per board). New jobs then go through the same screen, score and triage as
every board, and at most `fetch.per-run` of them go on to triage.

No sign-in, no browser. Jobs here have no in-platform apply: the company-site pass
(`connectors/ats/flows/apply.md`) applies where the posting links to a supported ATS.
Turn it off in Settings → Connectors, or `veyro connectors off remoteok`.
