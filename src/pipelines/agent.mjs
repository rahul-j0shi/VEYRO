// Runs started from the UI. Each run is a detached worker process
// (agent-worker.mjs) that streams its progress into run_events.
//   kind 'cli'   -> a veyro command (find, research)
//   kind 'agent' -> a background Claude session running a skill (apply, reachout)
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { now, startRun, finishRun } from '../db/index.mjs';
import { startApplyRun, dailyBackup } from '../domain/applications/gates.mjs';
import { signedOut } from '../libs/platform-signin/index.mjs';
import { logEvent } from '../domain/inbox/index.mjs';
import { REPO_ROOT } from '../config/paths.mjs';
import { loadConnectors } from '../connectors/registry.mjs';

// Boards a run can scan or apply on, and the ones whose find flow is code: both come from
// the connectors' descriptors (every active connector except outreach channels).
const ACTIVE = [...(await loadConnectors()).values()].filter((c) => c.kind !== 'channel' && (c.steps.includes('find') || c.steps.includes('apply')));
export const BOARDS = Object.freeze(ACTIVE.map((c) => c.id));

const KINDS = {
  find: 'cli',
  research: 'cli',
  apply: 'agent',
  reachout: 'agent',
  logins: 'agent',
};

// Sources whose find flow is code; every other board is scanned by Claude in Chrome.
const CODE_FIND = new Set(ACTIVE.filter((c) => c.descriptor.flows.find === 'code').map((c) => c.id));

/** cli for code work; agent for a Claude session (apply, reach-out, and scans of Chrome boards). */
export function kindFor(pipeline, params = {}) {
  if (pipeline === 'find' && params.connector && !CODE_FIND.has(params.connector)) return 'agent';
  return KINDS[pipeline];
}

/**
 * params:
 *   find:     { connector?, triage?: boolean, triageLimit? }
 *   research: { connector? }
 *   apply:    { boards: string[], cap: number, dryRun: boolean, model? }
 *   reachout: { leads?: number[], mode: 'send' | 'draft', model? }
 *   logins:   { boards?: string[] }   (all boards that need a sign-in when empty)
 */
export function startUiRun(db, pipeline, params = {}) {
  const kind = kindFor(pipeline, params);
  if (!kind) throw new Error(`can't start "${pipeline}" from the UI`);
  if (pipeline === 'find' && params.connector && !BOARDS.includes(params.connector)) throw new Error(`unknown board "${params.connector}"`);
  if (pipeline === 'apply') {
    const picked = (params.boards ?? []).filter((b) => BOARDS.includes(b));
    if (!picked.length) throw new Error('pick at least one board');
    const out = signedOut(db, picked);
    const boards = picked.filter((b) => !out.includes(b));
    if (!boards.length) throw new Error(`not signed in to ${out.join(', ')}, so it can't scan & apply. Sign in to it in Chrome, then press "I've signed in" (or Check) on Boards.`);
    params = { ...params, boards, signedOut: out, cap: Math.max(1, Math.min(50, Number(params.cap ?? 10))), dryRun: params.dryRun !== false };
  }
  if (pipeline === 'logins') params = { boards: (params.boards ?? []).filter((b) => BOARDS.includes(b)), model: 'haiku' };
  reapDeadRuns(db); // a run that died must not block this one
  const running = db.prepare(`SELECT id FROM runs WHERE kind = 'agent' AND status = 'running'`).get();
  if (kind === 'agent' && running) throw new Error(`run ${running.id} is still going: stop it or wait for it to finish`);

  if (pipeline === 'apply') dailyBackup(db);
  const id = pipeline === 'apply'
    ? startApplyRun(db, { caps: { default: params.cap }, dryRun: params.dryRun })
    : startRun(db, pipeline);
  db.prepare('UPDATE runs SET kind = ?, params_json = ? WHERE id = ?').run(kind, JSON.stringify(params), id);
  const what = pipeline === 'apply' ? ` on ${params.boards.join(', ')} (cap ${params.cap} per board${params.dryRun ? ', dry run' : ''})`
    : pipeline === 'find' && params.connector ? ` (scan of ${params.connector})`
      : pipeline === 'logins' ? ` (sign-in check${params.boards.length ? ` of ${params.boards.join(', ')}` : ', every board'})` : '';
  logEvent(db, id, 'info', `Started ${pipeline}${what}`);
  if (params.signedOut?.length) logEvent(db, id, 'warn', `Left out, not signed in: ${params.signedOut.join(', ')}. Sign in to them in Chrome, then press "I've signed in" on Boards.`);
  if (pipeline === 'find' && params.connector) db.prepare('UPDATE runs SET connector = ? WHERE id = ?').run(params.connector, id);

  const worker = spawn(process.execPath, [join(REPO_ROOT, 'src', 'pipelines', 'agent-worker.mjs'), String(id)], {
    cwd: REPO_ROOT, detached: true, stdio: 'ignore', env: { ...process.env, VEYRO_RUN: String(id) },
  });
  worker.unref();
  db.prepare('UPDATE runs SET pid = ? WHERE id = ?').run(worker.pid, id);
  return { run: id, kind, pid: worker.pid };
}

// A headless run gets SIGINT (Claude Code ends its turn cleanly; the worker sends SIGTERM after
// 10 s if it hasn't); a terminal run's whole process group gets SIGTERM.
function signalRun(run) {
  if (!run.pid) return;
  try {
    process.kill(-run.pid, run.launcher === 'headless' ? 'SIGINT' : 'SIGTERM'); // the whole group: worker + claude + browser helpers
  } catch {
    // already gone
  }
}

/** Pause a headless run: it stops at the end of its current step, keeping its session to resume. */
export function pauseUiRun(db, id) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(Number(id));
  if (!run) throw new Error(`no run ${id}`);
  if (run.status !== 'running') return { run: run.id, status: run.status };
  if (run.launcher !== 'headless') throw new Error('only background runs can be paused; stop this one instead');
  const params = JSON.parse(run.params_json ?? '{}');
  db.prepare('UPDATE runs SET params_json = ? WHERE id = ?').run(JSON.stringify({ ...params, pause: true }), run.id);
  db.prepare(`UPDATE prompts SET status = 'expired', answered_at = ? WHERE run_id = ? AND status = 'waiting'`).run(now(), run.id);
  logEvent(db, run.id, 'warn', 'Pausing: Claude Code stops after its current step');
  signalRun(run);
  return { run: run.id, status: 'pausing' };
}

/** Resume a paused run as a new run that continues the same Claude Code session. */
export function resumeUiRun(db, id) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(Number(id));
  if (!run) throw new Error(`no run ${id}`);
  const summary = JSON.parse(run.summary_json ?? '{}');
  if (!summary.paused || !run.session_id) throw new Error(`run ${run.id} wasn't paused`);
  const { pause, sites, ...params } = JSON.parse(run.params_json ?? '{}');
  const next = startUiRun(db, run.pipeline, { ...params, resume: run.session_id, resumedFrom: run.id });
  logEvent(db, run.id, 'info', `Resumed as run ${next.run}`);
  return next;
}

export function stopUiRun(db, id) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(Number(id));
  if (!run) throw new Error(`no run ${id}`);
  if (run.status !== 'running') return { run: run.id, status: run.status };
  signalRun(run);
  db.prepare(`UPDATE prompts SET status = 'expired', answered_at = ? WHERE run_id = ? AND status = 'waiting'`).run(now(), run.id);
  logEvent(db, run.id, 'error', 'Stopped by you');
  finishRun(db, run.id, 'failed', { stopped: true });
  return { run: run.id, status: 'failed' };
}

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM'; // someone else's process, but a live one
  }
};

// A run whose process died (machine slept, crash, closed terminal) would stay 'running' for good, and
// an agent run in that state blocks the next one. Runs with a pid close once it's gone. A run opened
// by a Claude Code session has no pid, so it closes a day after its last sign of life.
const NO_PID_HOURS = 24;
export function reapDeadRuns(db, at = Date.now()) {
  const cutoff = new Date(at - NO_PID_HOURS * 3_600_000).toISOString();
  const rows = db.prepare(`SELECT id, pid, MAX(started_at,
      COALESCE((SELECT MAX(e.at) FROM run_events e WHERE e.run_id = runs.id), ''),
      COALESCE((SELECT MAX(a.updated_at) FROM applications a WHERE a.run_id = runs.id), '')) AS last_seen
    FROM runs WHERE status = 'running'`).all();
  const dead = rows.filter((r) => (r.pid ? !isAlive(r.pid) : r.last_seen < cutoff));
  for (const r of dead) {
    logEvent(db, r.id, 'error', 'The run process ended without finishing');
    finishRun(db, r.id, 'failed', { lost: true });
    db.prepare('UPDATE runs SET finished_at = ? WHERE id = ?').run(r.last_seen, r.id); // it ended when it went quiet, not now
    db.prepare(`UPDATE prompts SET status = 'expired', answered_at = ? WHERE run_id = ? AND status = 'waiting'`).run(now(), r.id);
  }
  return dead.map((r) => r.id);
}
