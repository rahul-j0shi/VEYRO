#!/usr/bin/env node
// Detached worker for one UI-started run: node pipelines/agent-worker.mjs <run id>
// Streams progress into run_events and closes the run when done.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { openDb, finishRun } from '../core/db.mjs';
import { logEvent } from '../core/prompts.mjs';
import { doctor } from '../core/doctor.mjs';
import { REPO_ROOT } from '../core/paths.mjs';

loadEnv({ path: join(REPO_ROOT, '.env'), quiet: true });
const runId = Number(process.argv[2]);
const db = openDb();
const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId);
const params = JSON.parse(run?.params_json ?? '{}');
const log = (level, text) => logEvent(db, runId, level, text);

function finish(status, summary = {}) {
  const current = db.prepare('SELECT status FROM runs WHERE id = ?').get(runId)?.status;
  if (current === 'running') finishRun(db, runId, status, summary);
  log(status === 'ok' ? 'done' : 'error', status === 'ok' ? 'Finished' : `Ended: ${summary.error ?? status}`);
}

function stream(child, onLine, errLevel = 'warn') {
  createInterface({ input: child.stdout }).on('line', onLine);
  createInterface({ input: child.stderr }).on('line', (l) => l.trim() && log(errLevel, l.slice(0, 500)));
  return new Promise((resolve) => child.on('close', resolve));
}

// {"results":{"ats":{"newListings":3}},"screened":{"KEEP":2}} -> "ats: 3 new · screened: KEEP 2"
function summarize(obj) {
  const parts = [];
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (k === 'results') {
      for (const [c, r] of Object.entries(v ?? {})) {
        parts.push(r?.error ? `${c}: failed (${r.error})` : `${c}: ${r?.newListings ?? r?.yc?.newListings ?? 0} new`);
      }
    } else if (k === 'agentOnly') {
      if (v?.length) parts.push(`boards run in Apply: ${v.length}`);
    } else if (v && typeof v === 'object') {
      const kv = Object.entries(v).filter(([, x]) => typeof x === 'number').map(([a, x]) => `${a} ${x}`);
      if (kv.length) parts.push(`${k}: ${kv.join(', ')}`);
    }
  }
  return parts.join(' · ');
}

// ---- cli runs: a veyro command, its output becomes the log ----
async function cliRun() {
  const args = [join(REPO_ROOT, 'bin', 'veyro.mjs'), run.pipeline];
  if (params.connector) args.push('--connector', params.connector);
  if (params.offline) args.push('--offline');
  if (run.pipeline === 'find' && params.triage === false) args.push('--no-triage');
  if (run.pipeline === 'find' && params.triageLimit) args.push('--triage-limit', String(params.triageLimit));
  const child = spawn(process.execPath, args, { cwd: REPO_ROOT, env: process.env });
  // stderr carries the command's progress lines; stdout is its JSON result
  let out = '';
  const code = await stream(child, (l) => { out += `${l}\n`; }, 'progress');
  let summary = {};
  try {
    summary = JSON.parse(out.slice(out.indexOf('{')));
    const line = summarize(summary);
    if (line) log('progress', line);
  } catch {
    if (out.trim()) log('info', out.trim().slice(0, 1000));
  }
  finish(code === 0 ? 'ok' : 'failed', code === 0 ? summary : { error: `exit ${code}` });
}

// ---- agent runs: a background Claude session running a skill ----
const HEADLESS_RULES = (id) => `You are running unattended, started from the VEYRO web UI as run ${id}. Rahul watches the UI, not this session: plain-text questions reach nobody.
- Report progress after each board, each application and each skip: node bin/veyro.mjs log "<one line>"
- When you need Rahul (signed out of a board, a CAPTCHA, a required consent tick, a required question the answer bank does not cover, a value that is ASK in his profile), pause with:
  node bin/veyro.mjs ask '{"kind":"action"|"question","text":"<what to do or answer>","connector":"<board>","url":"<page>","save_to":"bank" or "me:<dotted.path>"}' --wait 600
  Exit 0: use the printed answer (or continue after an action). Exit 3: skip that item and move on.
- Never use a blanket workaround for a gate, cap, kill switch, CAPTCHA or consent tick.
- When done: node bin/veyro.mjs run finish ${id} ok '<json summary>' and end with a short report.`;

function agentPrompt(id) {
  if (run.pipeline === 'find') {
    return `Use the veyro-find skill (.claude/skills/veyro-find/SKILL.md), section "Board scan", for the board "${params.connector}".
Run id ${id}. Read .claude/skills/veyro-apply/boards/${params.connector === 'linkedin' ? 'linkedin-jobs' : params.connector}.md for how to search it.
This is a scan: search, read, judge and record. Never apply, claim, message or connect.`;
  }
  if (run.pipeline === 'apply') {
    return `Use the veyro-apply skill (.claude/skills/veyro-apply/SKILL.md).
This apply run already exists: run id ${id}, cap ${params.cap} per board, dry run: ${params.dryRun ? 'YES (fill forms, never click the final Submit)' : 'no'}.
Do NOT call "veyro run start"; use run ${id} in every claim.
Boards, in this order: ${params.boards.join(', ')}.
For each board, first check you are signed in (Step 0, "Signed in?"): record it with "veyro login set <board> in|out", and when
signed out ask Rahul to sign in (kind "action") before moving on. Then do Step 2's one pass:
queued fits first, filtered search, cards read by script, cheap screening, full JD only for likely fits,
record every card, apply to fits until the cap.`;
  }
  const leads = params.leads?.length ? `these outreach ids: ${params.leads.join(', ')}` : 'every lead with status needs_you, plus due follow-ups';
  return `Use the veyro-reachout skill (.claude/skills/veyro-reachout/SKILL.md). Run id ${id}.
Work on ${leads}. Mode: ${params.mode === 'draft' ? 'save Gmail drafts only (email send --draft), never send' : 'send'}.`;
}

const ALLOWED = [
  'Read', 'Grep', 'Glob', 'Skill',
  'Bash(node bin/veyro.mjs *)',
  'Bash(node vendor/career-ops/check-liveness.mjs *)',
  'Bash(node vendor/career-ops/fetch-jd.mjs *)',
  'Bash(node vendor/career-ops/posting-guard.mjs *)',
  'Bash(node vendor/career-ops/confirm-at-employer.mjs *)',
  'Write(./exports/**)',
  'mcp__claude-in-chrome',
  'mcp__playwright',
];

async function agentRun() {
  const needsChrome = ['apply', 'reachout', 'find'].includes(run.pipeline);
  log('info', 'Pre-flight checks');
  const pre = doctor(db, { chrome: needsChrome });
  for (const c of pre.checks.filter((x) => x.level !== 'ok')) log(c.level === 'error' ? 'error' : 'warn', `${c.label}: ${c.detail}${c.fix ? ` → ${c.fix}` : ''}`);
  const blocking = pre.checks.filter((c) => c.level === 'error' && ['claude', 'chrome', 'extension', 'profile', 'resumes', 'kill'].includes(c.id));
  if (blocking.length) return finish('failed', { error: `pre-flight failed: ${blocking.map((c) => c.label).join(', ')}` });
  log('info', 'Pre-flight passed; starting the Claude session');

  const args = ['-p', agentPrompt(runId),
    '--output-format', 'stream-json', '--verbose',
    '--model', params.model ?? 'sonnet',
    '--append-system-prompt', HEADLESS_RULES(runId),
    '--allowedTools', ...ALLOWED];
  if (needsChrome) args.splice(1, 0, '--chrome');
  const child = spawn('claude', args, { cwd: REPO_ROOT, env: { ...process.env, VEYRO_RUN: String(runId) }, stdio: ['ignore', 'pipe', 'pipe'] });

  let result = null;
  const code = await stream(child, (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.type === 'assistant') {
      for (const b of m.message?.content ?? []) {
        if (b.type === 'text' && b.text.trim()) log('info', b.text.trim().slice(0, 600));
        if (b.type === 'tool_use') {
          const cmd = b.input?.command ?? b.input?.url ?? b.input?.action ?? '';
          // veyro log calls already land as progress events; don't echo them
          if (!String(cmd).includes('veyro.mjs log')) log('tool', `${b.name.replace(/^mcp__claude-in-chrome__/, 'chrome: ')} ${String(cmd).slice(0, 200)}`.trim());
        }
      }
    }
    if (m.type === 'result') result = m;
  });

  const cost = result?.total_cost_usd ?? null;
  if (cost !== null) db.prepare('UPDATE runs SET cost_usd = ? WHERE id = ?').run(cost, runId);
  for (const d of result?.permission_denials ?? []) log('warn', `Blocked tool: ${d.tool_name} (not on the run's allowlist)`);
  if (result?.result) log('info', String(result.result).slice(0, 2000));
  const ok = code === 0 && result && !result.is_error;
  finish(ok ? 'ok' : 'failed', ok ? { cost_usd: cost } : { error: result?.subtype ?? `claude exited ${code}`, cost_usd: cost });
}

process.on('SIGTERM', () => process.exit(143));

try {
  if (!run) throw new Error(`no run ${runId}`);
  if (run.kind === 'cli') await cliRun();
  else await agentRun();
} catch (err) {
  log('error', String(err.message ?? err));
  finish('failed', { error: String(err.message ?? err) });
} finally {
  db.close();
}
