# LinkedIn (Easy Apply, connection notes, DMs)

Connector `linkedin` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/jobs.md`](flows/jobs.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/jobs.md`](flows/jobs.md) |
| `people` | finds people to contact (leads) | Claude in Chrome: [`flows/posts.md`](flows/posts.md) |
| `send` | delivers messages (through the outreach gates) | Claude in Chrome: [`flows/send.md`](flows/send.md) |

## Sign-in

Needs you signed in to https://www.linkedin.com/jobs in Chrome. VEYRO never signs in for you; the sign-in check opens https://www.linkedin.com/feed/, which only loads when you are signed in.

## Resume

The board sends the resume already on your profile there. Upload a variant once and record it: `veyro resume synced linkedin <slug>`.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  linkedin:
    enabled: false
```
