# VEYRO

A job-search engine that runs on your own machine. It finds jobs that fit your
profile, **applies** for you and **sends** outreach, within limits enforced in code.
Everything is kept in one SQLite file on your disk.

[![CI](https://github.com/rahul-j0shi/VEYRO/actions/workflows/ci.yml/badge.svg)](https://github.com/rahul-j0shi/VEYRO/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22.13+](https://img.shields.io/badge/node-22.13%2B-339933)

> **It acts in your name.** VEYRO submits real applications and sends real email.
> Start with dry runs. **Stop everything** in the UI, or `node bin/veyro.mjs stop "reason"`,
> blocks every submit and send.

## What it does

- **Find:** reads company career pages, public job feeds, Y Combinator and job boards, then
  scores each job against your profile.
- **Apply:** fills and submits applications with whichever of your resumes fits best.
- **Reach out:** drafts and sends emails and LinkedIn notes, and follows up.
- **Track:** applications, replies and interviews in a local web UI.

## Get started

You need:

- [Node](https://nodejs.org) 22.13 or newer
- [Claude Code](https://code.claude.com/docs/en/setup), signed in
- Python 3 with `openpyxl` (`pip install openpyxl`), for the Y Combinator directory
- To apply on job boards: Chrome with the [Claude in Chrome](https://code.claude.com/docs/en/chrome)
  extension, signed in to the same Claude account and to your boards

```bash
git clone https://github.com/rahul-j0shi/VEYRO.git veyro
cd veyro
npm run setup                       # install everything
node bin/veyro.mjs profile init     # create your profile
node bin/veyro.mjs init             # create the database
node bin/veyro.mjs resume build     # render your resumes
npm run ui                          # http://localhost:4317
```

Then, in the UI:

1. **Settings → Setup** checks each piece and shows how to fix what's missing.
2. **Runs → Run find** fills **Inbox → Ready to apply**, best match first.
3. **Runs → Scan & Apply** starts as a **dry run**: it fills each form but doesn't submit.
   Check the answers, then run it for real.

You can also work from Claude Code: open it in this folder and try `/veyro-find` or `/veyro-apply`.
More in [Using VEYRO](docs/usage.md), including troubleshooting.

## Job boards

| Source | Default |
|---|---|
| Company career pages (Greenhouse, Lever, Ashby and more), Y Combinator | on |
| Himalayas, Hacker News "Who is hiring", We Work Remotely | on |
| Instahyre, Wellfound, Hirist, hackajob, Cutshort, Shine, Foundit, Glassdoor, Uplers, Arc.dev, Google Jobs | on |
| LinkedIn, Naukri, Indeed | **off** |

LinkedIn, Naukri and Indeed forbid automation and may restrict your account. Turning one on means
accepting that risk. VEYRO never applies on Indeed. Switch boards in **Settings → Connectors**.

## Limits and privacy

- Every submit and send passes a check first: daily limits, cooldowns, repeat contact and the stop
  switch. By default that's at most 60 applications and 20 emails a day. Change limits in
  **Settings → Budgets**.
- VEYRO never enters passwords, solves CAPTCHAs, or answers questions about ID, bank details or
  demographics.
- Your data leaves your machine only as applications, email you send, and prompts to Claude. Your
  profile, database and settings are gitignored.

## Documentation

[Using VEYRO](docs/usage.md) · [Configuration](docs/configuration.md) ·
[Connectors](docs/connectors.md) · [Architecture](docs/architecture.md) ·
[Engine](docs/engine.md) · [Folder structure](docs/structure.md) · [Design](docs/spec.md)

## Contributing

Contributions are welcome, especially new job sources. Start with [CONTRIBUTING.md](CONTRIBUTING.md),
and report security issues privately ([SECURITY.md](SECURITY.md)).

## License

[MIT](LICENSE). Code and fonts by others: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
