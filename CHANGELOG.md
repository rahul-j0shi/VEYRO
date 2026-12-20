# Changelog

All notable changes. Dates are UTC.

## Unreleased: the modular refactor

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
