# Google Jobs (list only)

Connector `google-jobs` · kind: board · status: **beta** (playbook written, not yet run end to end; reports welcome)

| Flow | Does | How |
|---|---|---|
| `find` | job openings | Claude in Chrome: [`flows/board.md`](flows/board.md) |

## Sign-in

No account needed (https://www.google.com/search?q=software+engineer+jobs&ibp=htl;jobs).

## Resume

Never sends a resume.

## Needs

Loads only while these services exist: `signin`, `budgets`.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  google-jobs:
    enabled: false
```
