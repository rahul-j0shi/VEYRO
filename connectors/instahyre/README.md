# Instahyre

Connector `instahyre` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

Needs you signed in to https://www.instahyre.com/candidate/opportunities/ in Chrome. VEYRO never signs in for you; the sign-in check opens https://www.instahyre.com/candidate/opportunities/, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced instahyre <slug>`.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  instahyre:
    enabled: false
```
