// Sign-in checklist: is the user signed in to each board in Chrome?
// State lives in settings as login:<board> = {"state":"in"|"out","detail","at","by"}.
// Written by the sign-in run (a short Claude Code window with Claude in Chrome), by the
// Scan & Apply session when it lands on a login page, or by the user ("I've signed in").
import { now } from '../../db/index.mjs';
import { getSetting, setSetting } from '../../domain/applications/gates.mjs';

export const STATES = ['in', 'out'];

export function getLogin(db, board) {
  const v = getSetting(db, `login:${board}`);
  return v ? JSON.parse(v) : { state: 'unknown', detail: 'not checked yet', at: null, by: null };
}

export function setLogin(db, board, state, { detail = '', by = 'user' } = {}) {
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

// The prompt for a sign-in run (pipeline "logins"): open each board's signed-in page and record it.
export function checkPrompt(targets) {
  const list = targets.map((t) => `${t.id} ${t.url}`).join('\n');
  return `Check whether the user is signed in to each job board below, in their Chrome. Use Claude in Chrome only.
Open ONE new tab. For each line "<board> <url>": navigate the tab to the url, then be patient: wait about 5 seconds
(up to 15 for a slow page) and follow any redirect before judging. Read the address bar and the page header
(a small script returning location.pathname and the header's links and buttons, or a screenshot).
- Signed out: redirected to a login / sign-in / sign-up / register / join page, or to the public home page,
  or the header offers "Log in" / "Sign in" / "Login" with no account or profile menu.
- Signed in: their own dashboard, feed, profile, name or avatar.
- Unsure (the page never loaded, or a browser error page): say so; don't guess.
Never type, click a sign-in button, accept a cookie banner, or enter anything.
After each board run exactly one of:
  node bin/veyro.mjs login set <board> in "<what showed it>"
  node bin/veyro.mjs login set <board> out "<what showed it>"
  node bin/veyro.mjs log "<board>: could not tell (<why>)"
Close the tab at the end.

${list}`;
}
