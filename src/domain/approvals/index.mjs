// What a headless run may do without asking, what it must ask you for, and what it never does.
// Claude Code sends every permission request it can't settle itself to VEYRO's approve tool
// (--permission-prompt-tool mcp__veyro__approve); decide() answers it.
//
//   allow   the kill switch is off and you already said yes to this, in this run
//   deny    the kill switch is on, the step touches credentials or the system, or you said no
//   ask     everything else: an 'approval' prompt in the Inbox, which the run waits on
//
// Claude in Chrome is approved once per run for the run's sites (one Inbox card, not one per
// click). Any other step is approved one exact step at a time.
import { createHash } from 'node:crypto';
import { now } from '../../db/index.mjs';
import { getSetting } from '../../db/settings.mjs';
import { logEvent } from '../inbox/index.mjs';
import { describeTool, CHROME_SERVER } from '../../pipelines/run-stream.mjs';

// Steps no answer unlocks: credentials, shells out to the network, history rewrites, the system.
const NEVER = [
  /\.env\b/, /\.credentials\.json/, /\/\.claude(\/|\b)/, /\bANTHROPIC_[A-Z_]+/, /CLAUDE_CODE_OAUTH_TOKEN/, /GMAIL_APP_PASSWORD/,
  /\bsetup-token\b/, /\bclaude\s+auth\b/, /\bsudo\b/, /\brm\s+-[a-z]*r/, /\bgit\s+(push|reset|rebase|filter-branch)\b/,
  /\b(curl|wget)\b[^\n]*\|\s*(ba|z)?sh\b/, /\bssh\b/, /\bscp\b/, /\bchmod\s+[0-7]*7[0-7]*\b/, /\/etc\//, /~\/\.ssh|\.ssh\//,
];

export const isChrome = (tool) => String(tool).startsWith(`mcp__${CHROME_SERVER}__`);
const fingerprint = (tool, input) => createHash('sha1').update(`${tool}\n${JSON.stringify(input ?? {})}`).digest('hex').slice(0, 16);

/** Why this step is never allowed, or null. */
export function forbidden(tool, input) {
  if (isChrome(tool)) return null;
  const text = `${tool} ${JSON.stringify(input ?? {})}`;
  const hit = NEVER.find((re) => re.test(text));
  return hit ? 'this step touches credentials or the system, which a VEYRO run never does' : null;
}

function earlier(db, runId, scope) {
  return db.prepare(`SELECT status FROM prompts WHERE run_id = ? AND kind = 'approval' AND json_extract(detail_json, '$.scope') = ?
    AND status IN ('done', 'skipped') ORDER BY id DESC LIMIT 1`).get(runId, scope)?.status ?? null;
}

/**
 * @returns {{ behavior: 'allow' } | { behavior: 'deny', message: string } | { behavior: 'ask', prompt: { text, scope, connector, url } }}
 */
export function decide(db, runId, { tool_name: tool, input = {} }, { sites = [] } = {}) {
  const kill = getSetting(db, 'kill');
  if (kill) return { behavior: 'deny', message: `VEYRO is stopped (${kill}). Stop the task and report.` };
  const no = forbidden(tool, input);
  if (no) return { behavior: 'deny', message: `Not allowed: ${no}.` };

  const scope = isChrome(tool) ? 'chrome' : `step:${fingerprint(tool, input)}`;
  const before = earlier(db, runId, scope);
  if (before === 'done') return { behavior: 'allow' };
  if (before === 'skipped') return { behavior: 'deny', message: 'The user said no to this step in this run. Skip it.' };

  const text = isChrome(tool)
    ? `Let Claude in Chrome work in your browser for run ${runId}${sites.length ? ` on ${sites.join(', ')}` : ''}? It uses the boards you're signed in to. Every submit still goes through VEYRO's limits.`
    : `Run ${runId} wants to do something outside its usual steps: ${describeTool(tool, input) ?? tool}. Allow it once?`;
  return { behavior: 'ask', prompt: { text, scope, url: isChrome(tool) ? input.url ?? null : null } };
}

/** Put an approval in the Inbox; returns its id. */
export function requestApproval(db, runId, { text, scope, tool, input, connector = null, url = null }) {
  const r = db.prepare(`INSERT INTO prompts (run_id, kind, text, connector, url, detail_json, created_at)
    VALUES (?, 'approval', ?, ?, ?, ?, ?)`).run(runId, text, connector, url, JSON.stringify({ scope, tool, input }), now());
  logEvent(db, runId, 'info', `Waiting for your yes in the Inbox: ${text}`);
  return Number(r.lastInsertRowid);
}

/** The approval's state: 'waiting' | 'done' (allowed) | 'skipped' (denied) | 'expired'. */
export const approvalState = (db, id) => db.prepare('SELECT status FROM prompts WHERE id = ?').get(id)?.status ?? 'expired';
