# LinkedIn (Easy Apply, connection notes, DMs)

Connector `linkedin` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/jobs.md`](flows/jobs.md) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/jobs.md`](flows/jobs.md) |
| `people` | finds people to contact (leads) | Claude in Chrome: [`flows/posts.md`](flows/posts.md) |
| `send` | delivers messages (through the outreach gates) | Claude in Chrome: [`flows/send.md`](flows/send.md) |

## Terms

LinkedIn's terms bans scrapers, bots and automated methods to access the service, add contacts or send messages (User Agreement, section 8.2); LinkedIn restricts accounts it catches. Claude in Chrome on your signed-in account still counts as automation. So this connector is **off until you turn it on** (Settings → Connectors, or `veyro connectors on linkedin`), works only in your browser, and keeps to a human pace: 10 applications a day, 60 seconds apart, unless you change its budgets. Turning it on means accepting the risk to your account.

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
