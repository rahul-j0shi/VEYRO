# Indeed India

Connector `indeed` · kind: board · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Terms

Indeed's terms say: "Use of any automation, scripting, or bots to automate the Indeed Apply process outside of Indeed's official vendors and tooling is prohibited." So this connector reads Indeed and never applies there, and it's **off until you turn it on** (Settings → Connectors, or `veyro connectors on indeed`). Jobs with a company apply link are applied to on the company's site.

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
