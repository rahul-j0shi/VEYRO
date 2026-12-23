// Claude Code's stream-json output (claude -p --output-format stream-json --verbose) turned into
// run events for the Runs page. One JSON object per line; see
// https://code.claude.com/docs/en/headless#stream-responses for the event types.
//
// parseStreamLine(line, state) -> { events: [{ level, text }], state }
//   level is one of run_events.level: info, progress, tool, warn, error, done.
//   state carries what the runner needs once the run ends: session id, cost, turns,
//   whether Claude in Chrome connected, denials, and the final result text.

const MAX = 500;
const clip = (s, n = MAX) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export const CHROME_SERVER = 'claude-in-chrome';

export function initialState() {
  return { sessionId: null, model: null, chrome: null, costUsd: null, turns: null, result: null, isError: false, denials: [], ended: false, lastText: null };
}

/** A short, plain description of one tool call. */
export function describeTool(name = '', input = {}) {
  const n = String(name);
  if (n === 'Bash') return `ran: ${clip(input.command, 160)}`;
  if (n === 'Read') return `read ${input.file_path ?? input.path ?? ''}`.trim();
  if (n === 'Write' || n === 'Edit') return `${n === 'Write' ? 'wrote' : 'edited'} ${input.file_path ?? ''}`.trim();
  if (n === 'Grep' || n === 'Glob') return `searched files for ${clip(input.pattern, 80)}`;
  if (n === 'Skill') return `used the ${input.skill ?? input.name ?? 'a'} skill`;
  if (n === 'WebFetch') return `fetched ${input.url ?? ''}`.trim();
  if (n === 'WebSearch') return `searched the web for ${clip(input.query, 80)}`;
  if (n.startsWith(`mcp__${CHROME_SERVER}__`)) {
    const action = n.slice(`mcp__${CHROME_SERVER}__`.length);
    const url = input.url ?? input.href;
    return `Chrome: ${action.replace(/_/g, ' ')}${url ? ` ${url}` : ''}`;
  }
  if (n.startsWith('mcp__playwright__')) return `Playwright: ${n.slice('mcp__playwright__'.length).replace(/_/g, ' ')}`;
  if (n.startsWith('mcp__veyro__')) return null; // VEYRO's own tools log themselves
  return `used ${n}`;
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : c?.text ?? '')).join(' ');
  return '';
}

export function parseStreamLine(line, state = initialState()) {
  const events = [];
  const s = { ...state };
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    const t = clip(line);
    if (t) events.push({ level: 'info', text: t });
    return { events, state: s };
  }
  const sub = msg.parent_tool_use_id ? '  ' : ''; // subagent steps are indented

  if (msg.type === 'system' && msg.subtype === 'init') {
    s.sessionId = msg.session_id ?? s.sessionId;
    s.model = msg.model ?? s.model;
    const chrome = (msg.mcp_servers ?? []).find((m) => m.name === CHROME_SERVER);
    s.chrome = chrome ? chrome.status : 'absent';
    events.push({ level: 'info', text: `Claude Code started${s.model ? ` (${s.model})` : ''}` });
  } else if (msg.type === 'system' && msg.subtype === 'api_retry') {
    events.push({ level: 'warn', text: `Claude API ${msg.error ?? 'error'}: retrying (attempt ${msg.attempt}/${msg.max_retries})` });
  } else if (msg.type === 'system' && msg.subtype === 'permission_denied') {
    const what = describeTool(msg.tool_name, msg.tool_input ?? {}) ?? msg.tool_name;
    s.denials = [...s.denials, msg.tool_name];
    events.push({ level: 'warn', text: `Not allowed: ${what}` });
  } else if (msg.type === 'assistant') {
    for (const c of msg.message?.content ?? []) {
      if (c.type === 'text' && c.text?.trim() && !msg.parent_tool_use_id) {
        s.lastText = c.text.trim();
        events.push({ level: 'progress', text: clip(c.text, 1000) });
      }
      if (c.type === 'tool_use') {
        const d = describeTool(c.name, c.input ?? {});
        if (d) events.push({ level: 'tool', text: sub + d });
      }
    }
  } else if (msg.type === 'user') {
    for (const c of msg.message?.content ?? []) {
      if (c.type === 'tool_result' && c.is_error) events.push({ level: 'warn', text: `${sub}A step failed: ${clip(textOf(c.content), 300)}` });
    }
  } else if (msg.type === 'result') {
    s.ended = true;
    s.sessionId = msg.session_id ?? s.sessionId;
    s.costUsd = typeof msg.total_cost_usd === 'number' ? msg.total_cost_usd : s.costUsd;
    s.turns = msg.num_turns ?? s.turns;
    s.result = msg.result ?? null;
    s.isError = Boolean(msg.is_error) || (msg.subtype && msg.subtype !== 'success');
    for (const d of msg.permission_denials ?? []) s.denials = [...s.denials, d.tool_name ?? String(d)];
    const cost = s.costUsd != null ? ` · $${s.costUsd.toFixed(2)}` : '';
    const turns = s.turns != null ? ` · ${s.turns} turns` : '';
    if (s.isError) {
      const why = msg.subtype && msg.subtype !== 'success' ? msg.subtype.replace(/_/g, ' ') : clip(msg.result, 200);
      events.push({ level: 'error', text: `Claude Code stopped: ${why}${cost}${turns}` });
    } else {
      // the result repeats the session's last message, which is already in the log
      if (msg.result?.trim() && msg.result.trim() !== s.lastText) events.push({ level: 'progress', text: clip(msg.result, 1000) });
      events.push({ level: 'done', text: `Claude Code finished${cost}${turns}` });
    }
  }
  return { events, state: s };
}
