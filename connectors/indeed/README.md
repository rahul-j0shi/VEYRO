# Indeed India

Connector `indeed` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

Needs you signed in to https://in.indeed.com in Chrome. VEYRO never signs in for you; the sign-in check opens https://myjobs.indeed.com/, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced indeed <slug>`.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  indeed:
    enabled: false
```
