# Company career pages (public ATS boards)

Connector `ats` · kind: ats · status: **stable**

| Flow | Does | How |
|---|---|---|
| `find` | job openings | code (`adapter.mjs`) |
| `apply` | submits applications (through the gates) | Claude in Chrome: [`flows/apply.md`](flows/apply.md) |

## Resume

Each application uploads the resume variant the matcher picks for that job.

## Needs

Loads only while these services exist: `budgets`.

## Notes

Companies and title filters: profile/portals.yml. Career-site database: vendor/career-ops/employers/.

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  ats:
    enabled: false
```
