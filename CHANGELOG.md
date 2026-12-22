# Changelog

All notable changes. Dates are UTC.

## Unreleased: fetch, research and score

### Added
- Public job feeds as connectors: Himalayas, HN "Who is hiring", We Work Remotely.
- Company ATS boards found from listings on any source join the scan (profile/portals.yml is never changed).
- A score out of 100 per job with reasons; the queue and triage order by it.
- Company research during find: website, about, published addresses, within `research.per-day`.
- Fetch budgets per board (`fetch.per-run`, `fetch.pages-per-run`) and a cursor per feed.
- Cross-board dedupe: one job, the company ATS link as its apply link.
- An on/off switch per board, with each site's terms recorded and shown.
- Columns and filters (board, dates, company, status, score) on Discover, the Inbox, Applications and Companies.

### Removed
- `veyro import`, the one-time import from another tool's data folder.
- Unused Y Combinator scripts under `connectors/yc/py`.
- Vendored scripts, prompts and data VEYRO never used.
- The Remotive and RemoteOK connectors. Both ask for payment to use their feeds, so VEYRO no longer reads them.

### Fixed
- `veyro find --offline` no longer fetches the public feeds.
- `npm run test:e2e` reads your own database again.

### Changed
- The engine (scanners, liveness, CV rendering, ATS checks) is part of VEYRO, in `src/engine`, and can be changed like any other code (docs/engine.md).
- Evaluation, interview, reply and offer guides live next to the skills that use them.
- Requests identify themselves as `veyro`.
- Title screening follows the profile's target roles and band (`veyro targeting`), not a fixed list; triage's rules and brief come from the profile too.
- LinkedIn and Naukri are off by default (their terms ban automation) and keep to a human pace when on. Indeed is read only.

## 0.2.0: runs from the UI

### Added
- Background runs: Claude Code runs headless and streams each step to the run's page; Pause, Resume and Stop.
- Approvals in the Inbox (Allow / Say no) through VEYRO's own MCP server, with fixed rules for what's never allowed.
- Settings → Setup: each requirement in order, with its fix; checks how Claude Code is signed in.
- Your own version of a board's steps, with reset to default (`veyro flows`).
- Run presets (`veyro presets`, Runs → Presets).
- A README quick start that reaches a first dry run, and a troubleshooting table.

### Changed
- Chrome runs need Claude Code signed in with a Claude account (Claude in Chrome doesn't work with an API key); `runs.launcher: terminal` keeps the old window.

## 0.1.0: the modular refactor

### Added
- `src/kernel`: a Cordis-style plugin runtime (spatiotemporal composability): effects with inverses, services, `inject`, fibers, a loader.
- Budgets for every limit with system defaults and a clear source (`veyro budgets`): a total daily application cap, a daily cap on new drafts, mail cadence (per hour, jitter, quiet hours), configurable follow-up delay.
- `veyro.config.yml` (connectors on/off, budgets, resume tie-break, model, default boards) and `veyro config`.
- Connectors as descriptor + adapter + `flows/*.md`, with a README each and `connectors/_template`.
- Resume matching for any number of variants, with reasons and an optional small-model tie-break.
- Profile schema: sections, labels, progress; `veyro profile init` for first-time setup.
- UI: Inbox (replaces Queue and Needs you), a nine-item nav, Budgets in Settings, a sectioned Profile page.
- Open-source files: CONTRIBUTING, Code of Conduct, Security policy, issue and PR templates, CI.

### Changed
- `core/`, `pipelines/`, `resume/` moved under `src/`; the CLI split into command groups. Commands and outputs are unchanged.
- Personal values (links, voice, targeting) moved out of code and skills into `profile/`.
- A failed submit counts as ready to apply everywhere (it already did in the CLI).

### Fixed
- `veyro find` crashed after the scan (a missing import).
