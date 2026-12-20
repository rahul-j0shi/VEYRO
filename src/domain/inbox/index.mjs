// Run events (the live log the UI shows) and prompts (a run pausing for the user).
import { now } from '../../db/index.mjs';
import { setMeValue, appendAnswerBank } from '../profile/write.mjs';

const LEVELS = new Set(['info', 'progress', 'tool', 'warn', 'error', 'done']);

export function logEvent(db, runId, level, text) {
  if (!runId) return null;
  if (!LEVELS.has(level)) level = 'info';
  return Number(db.prepare('INSERT INTO run_events (run_id, at, level, text) VALUES (?,?,?,?)')
    .run(Number(runId), now(), level, String(text).slice(0, 4000)).lastInsertRowid);
}

export function events(db, runId, afterId = 0, limit = 500) {
  return db.prepare('SELECT id, at, level, text FROM run_events WHERE run_id = ? AND id > ? ORDER BY id LIMIT ?')
    .all(Number(runId), Number(afterId), limit);
}

/**
 * Open a prompt. kind 'question' wants a typed answer; 'action' wants the user to
 * do something (solve a CAPTCHA, sign in) and press Done.
 * save_to: 'me:<dotted.path>' or 'bank' persists an answer to the profile.
 */
export function ask(db, { run = null, kind = 'question', text, connector = null, url = null, save_to = null }) {
  if (!text) throw new Error('ask needs text');
  if (!['question', 'action'].includes(kind)) throw new Error('kind must be question or action');
  if (save_to && save_to !== 'bank' && !/^me:[a-z0-9_.]+$/i.test(save_to)) throw new Error('save_to must be "bank" or "me:<dotted.path>"');
  const id = Number(db.prepare(`INSERT INTO prompts (run_id, kind, text, connector, url, save_to, created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(run, kind, text, connector, url, save_to, now()).lastInsertRowid);
  logEvent(db, run, 'warn', `Waiting for you: ${text}`);
  return id;
}

export function getPrompt(db, id) {
  return db.prepare('SELECT * FROM prompts WHERE id = ?').get(Number(id));
}

/** The user's reply: { answer } for a question, { status: 'done' | 'skipped' } for anything. */
export function answerPrompt(db, id, { answer = null, status = null }) {
  const p = getPrompt(db, id);
  if (!p) throw new Error(`no prompt ${id}`);
  if (p.status !== 'waiting') throw new Error(`prompt ${id} is already ${p.status}`);
  const final = status ?? (answer !== null && answer !== '' ? 'answered' : null);
  if (!['answered', 'done', 'skipped'].includes(final)) throw new Error('give an answer, or status done / skipped');
  if (final === 'answered' && p.kind === 'question' && p.save_to) {
    if (p.save_to === 'bank') appendAnswerBank(p.text, answer);
    else setMeValue(p.save_to.slice(3), answer);
  }
  db.prepare('UPDATE prompts SET answer = ?, status = ?, answered_at = ? WHERE id = ?').run(answer, final, now(), p.id);
  const said = p.kind === 'approval' ? (final === 'skipped' ? 'You said no' : 'You allowed it') : final === 'skipped' ? 'You skipped' : 'You answered';
  logEvent(db, p.run_id, 'info', `${said}: ${p.text}`);
  return { id: p.id, status: final };
}

export const waitingPrompts = (db) =>
  db.prepare(`SELECT p.*, r.pipeline FROM prompts p LEFT JOIN runs r ON r.id = p.run_id WHERE p.status = 'waiting' ORDER BY p.created_at`).all();

export function expirePrompt(db, id) {
  db.prepare(`UPDATE prompts SET status = 'expired', answered_at = ? WHERE id = ? AND status = 'waiting'`).run(now(), Number(id));
}

// Open questions logged by flows (non-blocking): answering one adds it to the bank.
export function answerQuestion(db, id, answer) {
  const q = db.prepare('SELECT * FROM open_questions WHERE id = ?').get(Number(id));
  if (!q) throw new Error(`no question ${id}`);
  if (!answer) throw new Error('answer is empty');
  appendAnswerBank(q.question, answer);
  db.prepare('UPDATE open_questions SET answer = ?, answered_at = ? WHERE id = ?').run(answer, now(), q.id);
  return { id: q.id };
}
