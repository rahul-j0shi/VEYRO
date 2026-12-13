// Sign-in checklist: is Rahul signed in to each board in Chrome?
// State lives in settings as login:<board> = {"state":"in"|"out","detail","at","by"}.
// Written by the sign-in check (a short Haiku + Claude in Chrome session), by the
// Scan & Apply session when it lands on a login page, or by Rahul ("I've signed in").
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { now } from './db.mjs';
import { getSetting, setSetting } from './gates.mjs';

export const STATES = ['in', 'out'];

export function getLogin(db, board) {
  const v = getSetting(db, `login:${board}`);
  return v ? JSON.parse(v) : { state: 'unknown', detail: 'not checked yet', at: null, by: null };
}

export function setLogin(db, board, state, { detail = '', by = 'rahul' } = {}) {
  if (!STATES.includes(state)) throw new Error(`login state must be one of ${STATES.join(', ')}`);
  const saved = { state, detail: String(detail).slice(0, 200), at: now(), by };
  setSetting(db, `login:${board}`, JSON.stringify(saved));
  return saved;
}

export function logins(db, boards) {
  return Object.fromEntries(boards.map((b) => [b, getLogin(db, b)]));
}

// Boards a Scan & Apply run must leave out: the last check says signed out.
export function signedOut(db, boards) {
  return boards.filter((b) => getLogin(db, b).state === 'out');
}

export function checkPrompt(targets) {
  const list = targets.map((t) => `${t.id} ${t.url}`).join('\n');
  return `Check whether the user is signed in to each job board below, in their Chrome. Use Claude in Chrome only.
Open ONE new tab and, for each line "<board> <url>", navigate that tab to the url, wait about 3 seconds, then read the address bar and the top of the page with one small script
(e.g. JSON.stringify({path: location.pathname, head: document.body.innerText.slice(0, 600)})).
SIGNED OUT when the page redirected to a login / sign-in / sign-up / register page, or redirected to the public home page, or its header offers "Log in" / "Sign in" / "Login" with no account or profile menu.
SIGNED IN when it shows the user's own dashboard, feed, profile, name or avatar.
UNSURE when the page did not load. Do not type, click sign-in buttons, or enter anything. Close the tab at the end.
Reply with one line per board and nothing else:
LOGIN <board> IN|OUT|UNSURE <short reason>

${list}`;
}

export function parseCheck(text) {
  const out = {};
  for (const line of String(text).split('\n')) {
    const m = line.trim().match(/^LOGIN\s+(\S+)\s+(IN|OUT|UNSURE)\b\s*(.*)$/i);
    if (m) out[m[1]] = { state: m[2].toLowerCase(), detail: m[3].trim() };
  }
  return out;
}

// One Haiku session checks every board given (a page load each, no typing).
export function checkLogins(db, targets, { timeout = 600_000 } = {}) {
  const r = spawnSync('claude', ['-p', '--chrome', '--model', 'haiku', '--setting-sources', '',
    '--allowedTools', 'mcp__claude-in-chrome', '--output-format', 'json', checkPrompt(targets)],
  { encoding: 'utf8', cwd: tmpdir(), timeout, input: '', env: { ...process.env, MAX_THINKING_TOKENS: '0' } });
  let found = {};
  try {
    const j = JSON.parse(r.stdout);
    const denied = (j.permission_denials ?? []).filter((d) => String(d.tool_name).startsWith('mcp__claude-in-chrome'));
    if (denied.length) return { error: 'background sessions are refused the Claude in Chrome tools (permission denied), so nothing was checked', results: {} };
    found = parseCheck(j.result);
  } catch {
    return { error: ((r.stderr || r.stdout || 'claude did not answer').split('\n')[0]).slice(0, 200), results: {} };
  }
  const results = {};
  for (const t of targets) {
    const f = found[t.id];
    if (f && f.state !== 'unsure') results[t.id] = setLogin(db, t.id, f.state, { detail: f.detail, by: 'check' });
    else results[t.id] = { state: 'unknown', detail: f?.detail || 'no answer for this board' };
  }
  return { results };
}
