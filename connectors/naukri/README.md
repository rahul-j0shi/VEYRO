# Naukri

Connector `naukri` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

Needs you signed in to https://www.naukri.com in Chrome. VEYRO never signs in for you; the sign-in check opens https://www.naukri.com/mnjuser/homepage, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced naukri <slug>`.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  naukri:
    enabled: false
```
