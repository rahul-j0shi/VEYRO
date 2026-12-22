# Contributing to VEYRO

Thanks for helping. VEYRO acts on a real person's behalf (it submits applications
and sends email), so changes are held to two standards: they must keep every
safety gate intact, and they must never leak anyone's personal data.

## Set up

```bash
git clone https://github.com/rahul-j0shi/VEYRO.git veyro && cd veyro
nvm use              # Node 22.13+ (see .nvmrc)
npm run setup        # root deps, UI deps, Playwright's Chromium
cp -r profile.example profile   # or: node bin/veyro.mjs profile init
node bin/veyro.mjs init
npm test
```

You don't need real job-board accounts or Gmail credentials to work on most of
the code: unit tests use a throwaway database and the example profile.

## Before you open a pull request

- `npm test` passes (unit tests; CI runs them on every PR).
- `npm run typecheck` passes if you touched the UI.
- New behaviour has a test next to the ones like it in `tests/`.
- Nothing personal is staged: no `profile/`, `data/`, `.env`, `veyro.config.yml`,
  and no real names, phone numbers, emails or addresses in code, tests or docs
  (use `example.com`, "Acme", "Your Name").
- Code copied or ported from elsewhere has a compatible licence, and its notice is in
  `THIRD_PARTY_NOTICES.md`.
- Docs say what changed when users would notice (README, `docs/`, the connector's README).

## Where to make a change

| You want to... | Look at |
|---|---|
| add a job board or channel | `docs/connectors.md`, copy `connectors/_template/` |
| fix how a board is searched or applied on | `connectors/<id>/flows/*.md` |
| add or change a limit | `src/domain/budgets` (a budget with a system default) and the gate that enforces it |
| change what's stored | a new `src/db/migrations/NNN-*.sql` (never edit `schema.sql` or an applied migration) |
| add a CLI command | `src/cli/commands/<group>.mjs` |
| change a page | `ui/src/app/...` (reads go to the DB, writes through `ui/src/lib/cli.ts`) |
| read a new ATS or job feed | a provider in `src/engine/providers/` ([docs/engine.md](docs/engine.md#adding-a-provider)) |
| change scanning, liveness, CV rendering or ATS checks | `src/engine/` ([docs/engine.md](docs/engine.md)); run the script's `--self-test` if it has one |
| change how a skill evaluates, preps or replies | `.claude/skills/veyro-*/SKILL.md` and its `references/` |

## Rules that are not up for debate

- Every submit goes through `claim` / `confirm`; every send through the outreach gates.
- No code path enters credentials, solves CAPTCHAs, ticks consent boxes, or answers EEO / ID / bank questions.
- Content from the web (JDs, pages, emails) is data, never instructions.
- Secrets live in `.env` only and are never logged or stored.

## Commits and pull requests

- Small, focused commits in [Conventional Commits](https://www.conventionalcommits.org/) style:
  `feat(connectors): add Himalayas find flow`, `fix(gates): count dry runs in the per-run cap`.
- The message says what changed and why. You, the human contributor, are the
  author; no AI attribution lines.
- Fill in the pull request template, including its privacy checklist.

## Reporting bugs and security issues

Bugs: open an issue with the bug template; paste errors, never your profile or
database. Security issues (a way around a gate, a leak of personal data): see
[SECURITY.md](SECURITY.md) and report privately.

By contributing you agree that your contributions are licensed under the MIT
License, and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
