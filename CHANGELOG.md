# Changelog

All notable changes. Dates are UTC.

## Unreleased: runs from the UI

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
