// Runs started from the UI. Each run is a detached worker process
// (agent-worker.mjs) that streams its progress into run_events.
//   kind 'cli'   -> a veyro command (find, research)
//   kind 'agent' -> a background Claude session running a skill (apply, reachout)
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { now, startRun, finishRun } from '../core/db.mjs';
import { startApplyRun } from '../core/gates.mjs';
import { logEvent } from '../core/prompts.mjs';
import { REPO_ROOT } from '../core/paths.mjs';

export const BOARDS = ['naukri', 'linkedin', 'instahyre', 'wellfound', 'yc', 'foundit', 'indeed', 'glassdoor', 'hirist', 'hackajob', 'cutshort', 'shine', 'uplers', 'arc', 'ats', 'nextraise', 'google-jobs'];

const KINDS = {
  find: 'cli',
  research: 'cli',
  apply: 'agent',
  reachout: 'agent',
};

// Sources whose find step is code; every other board is scanned by Claude in Chrome.
const CODE_FIND = new Set(['ats', 'yc']);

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
 */
export function startUiRun(db, pipeline, params = {}) {
  const kind = kindFor(pipeline, params);
  if (!kind) throw new Error(`can't start "${pipeline}" from the UI`);
  if (pipeline === 'find' && params.connector && !BOARDS.includes(params.connector)) throw new Error(`unknown board "${params.connector}"`);
  if (pipeline === 'apply') {
    const boards = (params.boards ?? []).filter((b) => BOARDS.includes(b));
    if (!boards.length) throw new Error('pick at least one board');
    params = { ...params, boards, cap: Math.max(1, Math.min(50, Number(params.cap ?? 10))), dryRun: params.dryRun !== false };
  }
  const running = db.prepare(`SELECT id FROM runs WHERE kind = 'agent' AND status = 'running'`).get();
  if (kind === 'agent' && running) throw new Error(`run ${running.id} is still going: stop it or wait for it to finish`);

  const id = pipeline === 'apply'
    ? startApplyRun(db, { caps: { default: params.cap }, dryRun: params.dryRun })
    : startRun(db, pipeline);
  db.prepare('UPDATE runs SET kind = ?, params_json = ? WHERE id = ?').run(kind, JSON.stringify(params), id);
  const what = pipeline === 'apply' ? ` on ${params.boards.join(', ')} (cap ${params.cap} per board${params.dryRun ? ', dry run' : ''})`
    : pipeline === 'find' && params.connector ? ` (scan of ${params.connector})` : '';
  logEvent(db, id, 'info', `Started ${pipeline}${what}`);
  if (pipeline === 'find' && params.connector) db.prepare('UPDATE runs SET connector = ? WHERE id = ?').run(params.connector, id);

  const worker = spawn(process.execPath, [join(REPO_ROOT, 'pipelines', 'agent-worker.mjs'), String(id)], {
    cwd: REPO_ROOT, detached: true, stdio: 'ignore', env: { ...process.env, VEYRO_RUN: String(id) },
  });
  worker.unref();
  db.prepare('UPDATE runs SET pid = ? WHERE id = ?').run(worker.pid, id);
  return { run: id, kind, pid: worker.pid };
}

export function stopUiRun(db, id) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(Number(id));
  if (!run) throw new Error(`no run ${id}`);
  if (run.status !== 'running') return { run: run.id, status: run.status };
  if (run.pid) {
    try {
      process.kill(-run.pid, 'SIGTERM'); // the whole group: worker + claude + browser helpers
    } catch {
      // already gone
    }
  }
  db.prepare(`UPDATE prompts SET status = 'expired', answered_at = ? WHERE run_id = ? AND status = 'waiting'`).run(now(), run.id);
  logEvent(db, run.id, 'error', 'Stopped by you');
  finishRun(db, run.id, 'failed', { stopped: true });
  return { run: run.id, status: 'failed' };
}

// A worker that died without finishing (machine slept, crash) leaves a 'running' row.
export function reapDeadRuns(db) {
  const rows = db.prepare(`SELECT id, pid FROM runs WHERE status = 'running' AND kind IS NOT NULL`).all();
  for (const r of rows) {
    let alive = false;
    try {
      process.kill(r.pid, 0);
      alive = true;
    } catch {
      alive = false;
    }
    if (!alive) {
      logEvent(db, r.id, 'error', 'The run process ended without finishing');
      finishRun(db, r.id, 'failed', { lost: true });
    }
  }
}
