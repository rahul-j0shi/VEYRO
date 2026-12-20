# Y Combinator (companies, founders, Work at a Startup jobs)

Connector `yc` · kind: directory · status: **stable**

| Flow | Does | How |
|---|---|---|
| `research` | companies and founders | code (`adapter.mjs`) |
| `find` | job openings | code (`adapter.mjs`) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

Needs you signed in to https://www.workatastartup.com in Chrome. VEYRO never signs in for you; the sign-in check opens https://www.workatastartup.com/companies, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced yc <slug>`.

## Limits

- `applications.per-week`: 5 (the board's own limit; override with `veyro budgets set applications.per-week <n> --board yc`)

## Needs

Loads only while these services exist: `signin`, `budgets`.

## Notes

Research and find are code (public YC pages, cached under profile/data/yc). Apply needs a signed-in YC account.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  yc:
    enabled: false
```
