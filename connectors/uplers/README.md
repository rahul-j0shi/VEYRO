# Uplers (remote, India talent)

Connector `uplers` · kind: board · status: **beta** (playbook written, not yet run end to end; reports welcome)

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

Needs you signed in to https://platform.uplers.com/talent/joinus in Chrome. VEYRO never signs in for you; the sign-in check opens https://platform.uplers.com/talent/joinus, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced uplers <slug>`.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  uplers:
    enabled: false
```
