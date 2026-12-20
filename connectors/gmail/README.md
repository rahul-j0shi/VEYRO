# Gmail (SMTP send, IMAP drafts and replies)

Connector `gmail` · kind: channel · status: **stable**

| Flow | Does | How |
|---|---|---|
| `draft` | writes messages without sending | code (`adapter.mjs`) |
| `send` | delivers messages (through the outreach gates) | code (`adapter.mjs`) |

## Resume

The chosen resume variant is attached to each email.

## Needs

Loads only while these services exist: `mail`, `budgets`. `mail` exists once `GMAIL_USER` and `GMAIL_APP_PASSWORD` are in `.env`.

## Notes

Needs GMAIL_USER and GMAIL_APP_PASSWORD in .env (an app password, never the account password).

Turn it off in `veyro.config.yml`:

```yaml
connectors:
  gmail:
    enabled: false
```
