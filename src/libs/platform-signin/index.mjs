// Sign-in checklist: is the user signed in to each board in Chrome?
// State lives in settings as login:<board> = {"state":"in"|"out","detail","at","by"}.
// Written by the sign-in run (a short Claude Code session with Claude in Chrome), by the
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

// What a page says about being signed in, as one line of text: cheaper and steadier than a screenshot.
const EVIDENCE = `(() => {
  const words = [...document.querySelectorAll('a, button')].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim().replace(/\\s+/g, ' ')).filter((t) => t && t.length < 24);
  const pick = (re) => [...new Set(words.filter((t) => re.test(t)))].slice(0, 4).join(', ') || 'none';
  const menu = document.querySelector('[class*="avatar" i], [alt*="profile" i], [aria-label*="profile" i], [aria-label*="account" i]');
  return [location.host + location.pathname, document.title.slice(0, 50), 'sign-in buttons: ' + pick(/^(log ?in|sign ?in|sign ?up|register|join)\\b/i),
    'account links: ' + pick(/^(log ?out|sign ?out|my |profile|messages?|applied|applications)\\b/i), menu ? 'has an avatar or account menu' : 'no avatar'].join(' | ');
})()`;

// The prompt for a sign-in run (pipeline "logins"): open each board's signed-in page and record it.
export function checkPrompt(targets) {
  const list = targets.map((t) => `${t.id} ${t.url}`).join('\n');
  return `Check whether the user is signed in to each job board below, in their Chrome. Use Claude in Chrome only.
Open ONE new tab. Take the boards three at a time with browser_batch: for each, navigate to its url, wait 5 seconds
(redirects finish in that time), and run this script, which returns one line about the page:

${EVIDENCE}

- Signed out: the address is a login / sign-in / sign-up / register / join page or the public home page, or it
  offers a sign-in button and nothing of the user's.
- Signed in: an account menu, avatar or account links, and no sign-in button.
- Unclear (still loading, an error page, mixed signs): wait 10 seconds and run the script once more; still unclear →
  one screenshot at scale 0.4. Don't guess.
Never type, click a sign-in button, accept a cookie banner, or enter anything.
Then record every board you could judge in one command, with what showed it:
  node bin/veyro.mjs login set "<board>=in:<what showed it>" "<board>=out:<what showed it>" ...
and for each you couldn't: node bin/veyro.mjs log "<board>: could not tell (<why>)"
Close the tab at the end.

${list}`;
}
