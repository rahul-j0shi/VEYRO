# Security policy

VEYRO acts for a real person: it submits applications, sends email from their
account and stores their personal data. A security issue here is anything that
could make it act without its gates, or leak that data.

Examples:
- a way to submit or send that skips `claim` / `confirm`, a budget, a cooldown or the kill switch;
- external content (a JD, a page, an email) that can steer a flow or extract data;
- credentials or profile data written to logs, the database, run events or git;
- a run step that reaches a credential (VEYRO's `.env`, Claude Code's sign-in) or
  gets past the approval rules in `src/domain/approvals`;
- the UI reachable from another machine.

## Reporting

Please report privately, not in a public issue: use GitHub's
**Report a vulnerability** (Security → Advisories) on this repository. Include
steps to reproduce and what you expected; never include real credentials or
someone's profile data. You can expect an answer within a week.

## For users

- Keep `.env`, `profile/`, `data/` and `veyro.config.yml` off any shared drive or repo.
- Use a Gmail **app password**, never your account password; revoke it when you stop using VEYRO.
- VEYRO never handles your Claude sign-in: Claude Code keeps it, and runs can't read
  `.env`, `~/.claude` or run `claude auth`. Report anything that gets around that.
- The UI listens on 127.0.0.1 only. Don't expose it.
- `veyro stop "<reason>"` (or Stop everything in the UI) blocks every submit and send until `veyro go`.
