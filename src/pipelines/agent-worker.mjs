#!/usr/bin/env node
// Detached worker for one UI-started run: node pipelines/agent-worker.mjs <run id>
// Streams progress into run_events and closes the run when done.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { openDb, finishRun } from '../db/index.mjs';
import { logEvent } from '../domain/inbox/index.mjs';
import { doctor } from '../libs/platform-doctor/index.mjs';
import { loadConnectors } from '../connectors/registry.mjs';
import { checkPrompt } from '../libs/platform-signin/index.mjs';
import { DATA_DIR, REPO_ROOT } from '../config/paths.mjs';

loadEnv({ path: join(REPO_ROOT, '.env'), quiet: true });
const runId = Number(process.argv[2]);
const db = openDb();
const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId);
const params = JSON.parse(run?.params_json ?? '{}');
const log = (level, text) => logEvent(db, runId, level, text);

function finish(status, summary = {}) {
  const current = db.prepare('SELECT status FROM runs WHERE id = ?').get(runId)?.status;
  if (current !== 'running') return;
  finishRun(db, runId, status, summary);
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
const RUN_RULES = (id) => `This session was opened from the VEYRO web UI as run ${id}. Rahul may be watching the UI rather than this window, so route everything through VEYRO:
- Report progress after each board, each application and each skip: node bin/veyro.mjs log "<one line>"
- When you need Rahul (signed out of a board, a CAPTCHA, a required consent tick, a required question the answer bank does not cover, a value that is ASK in his profile), pause with:
  node bin/veyro.mjs ask '{"kind":"action"|"question","text":"<what to do or answer>","connector":"<board>","url":"<page>","save_to":"bank" or "me:<dotted.path>"}' --wait 600
  Exit 0: use the printed answer (or continue after an action). Exit 3: skip that item and move on.
- Never use a blanket workaround for a gate, cap, kill switch, CAPTCHA or consent tick.
- When done: node bin/veyro.mjs run finish ${id} ok '<json summary>', end with a short report, and tell Rahul he can close this window (/exit).`;

async function agentPrompt(id) {
  if (run.pipeline === 'logins') {
    const all = [...(await loadConnectors()).values()].filter((c) => c.requiresLogin);
    const pick = params.boards?.length ? all.filter((c) => params.boards.includes(c.id)) : all;
    return `Run id ${id}: a sign-in check. Do not search, apply or message anything.\n\n${checkPrompt(pick.map((c) => ({ id: c.id, url: c.loginCheckUrl ?? c.loginUrl })))}`;
  }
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

// Company career pages apply on these hosts; an apply run over the ATS queue needs them all.
const ATS_SITES = ['https://boards.greenhouse.io', 'https://jobs.lever.co', 'https://jobs.ashbyhq.com', 'https://apply.workable.com', 'https://myworkdayjobs.com'];

// Every site this run will drive in Chrome, so all approvals can be asked for at once, up front.
async function sitesFor() {
  const all = await loadConnectors();
  const url = (id) => all.get(id)?.loginCheckUrl ?? all.get(id)?.loginUrl;
  let ids = [];
  if (run.pipeline === 'apply') ids = params.boards ?? [];
  else if (run.pipeline === 'find') ids = [params.connector];
  else if (run.pipeline === 'reachout') ids = ['linkedin'];
  else if (run.pipeline === 'logins') ids = params.boards?.length ? params.boards : [...all.values()].filter((c) => c.requiresLogin).map((c) => c.id);
  const sites = ids.filter((id) => id !== 'ats').map(url).filter(Boolean);
  // YC queue entries link to ycombinator.com job pages; Apply then continues on workatastartup.com.
  if (ids.includes('yc')) sites.push('https://www.ycombinator.com/jobs');
  if (ids.includes('ats')) sites.push(...ATS_SITES);
  return [...new Set(sites)];
}

const permissionsFirst = (sites) => `Step 0, before anything else: permissions up front. Rahul is at the window now and won't be later.
Open ONE tab and visit each of these sites in turn, waiting a few seconds on each, without doing anything there,
so every Claude in Chrome approval comes up now, together:
${sites.map((s) => `- ${s}`).join('\n')}
Then: node bin/veyro.mjs log "Permissions done; working unattended now", and start the task below in the same tab.
If a site is refused, skip it for this run and say so in the report.

`;

// Pinned models: the UI picks a name, the run gets an exact model and effort.
// Sonnet 5 at medium effort for applying and outreach (notes need thought; clicking forms doesn't need more).
const MODELS = { sonnet: 'claude-sonnet-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-4-5-20251001' };
const modelFor = () => MODELS[params.model] ?? params.model ?? MODELS.sonnet;
const effortFor = () => params.effort ?? (run.pipeline === 'logins' ? 'low' : 'medium');

// Claude in Chrome asks for an interactive approval that a background (-p) session can't give,
// so an agent run opens a visible Claude Code window running the same skill. Progress, questions
// and gates still go through bin/veyro.mjs, so the UI follows the run as before.
const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;

function launcher(dir) {
  const allowed = ALLOWED.map(shq).join(' ');
  return `#!/usr/bin/env bash
# VEYRO run ${runId}: opened from the web UI.
cd ${shq(REPO_ROOT)} || exit 1
export VEYRO_RUN=${runId}
node bin/veyro.mjs run pid ${runId} $$ >/dev/null
echo "VEYRO run ${runId}. Approve these now; after that it works on its own:"
echo "  - this folder (first time only) and Claude in Chrome"
sed 's/^/  - Chrome on /' ${shq(join(dir, 'sites.txt'))}
echo
claude --chrome --model ${shq(modelFor())} --effort ${shq(effortFor())} \\
  --append-system-prompt "$(cat ${shq(join(dir, 'rules.txt'))})" \\
  --allowedTools ${allowed} \\
  -- "$(cat ${shq(join(dir, 'prompt.txt'))})"
echo
echo "VEYRO run ${runId}: this window can be closed."
sleep 5
`;
}

function terminalEnv() {
  const env = { ...process.env, VEYRO_RUN: String(runId) };
  env.DISPLAY ??= ':0';
  const bus = `/run/user/${process.getuid()}/bus`;
  if (!env.DBUS_SESSION_BUS_ADDRESS && existsSync(bus)) env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${bus}`;
  return env;
}

async function agentRun() {
  const needsChrome = ['apply', 'reachout', 'find', 'logins'].includes(run.pipeline);
  log('info', 'Pre-flight checks');
  const pre = doctor(db, { chrome: needsChrome });
  for (const c of pre.checks.filter((x) => x.level !== 'ok')) log(c.level === 'error' ? 'error' : 'warn', `${c.label}: ${c.detail}${c.fix ? ` → ${c.fix}` : ''}`);
  const needed = run.pipeline === 'logins' ? ['claude', 'chrome', 'extension'] : ['claude', 'chrome', 'extension', 'profile', 'resumes', 'kill'];
  const blocking = pre.checks.filter((c) => c.level === 'error' && needed.includes(c.id));
  if (blocking.length) return finish('failed', { error: `pre-flight failed: ${blocking.map((c) => c.label).join(', ')}` });

  const dir = join(DATA_DIR, 'runs', String(runId));
  mkdirSync(dir, { recursive: true });
  const sites = await sitesFor();
  writeFileSync(join(dir, 'prompt.txt'), (sites.length ? permissionsFirst(sites) : '') + await agentPrompt(runId));
  writeFileSync(join(dir, 'sites.txt'), sites.join('\n'));
  writeFileSync(join(dir, 'rules.txt'), RUN_RULES(runId));
  const script = join(dir, 'run.sh');
  writeFileSync(script, launcher(dir), { mode: 0o755 });

  log('info', `Pre-flight passed; opening a Claude Code window. It asks for every approval first${sites.length ? ` (Chrome on ${sites.length} site${sites.length > 1 ? 's' : ''})` : ''}: approve them there, then it works on its own and reports here.`);
  const term = spawn('gnome-terminal', ['--wait', `--title=VEYRO run ${runId}`, '--', 'bash', script], { env: terminalEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  term.stderr.on('data', (d) => { err += d; });
  const code = await new Promise((resolve) => {
    term.on('error', (e) => { err += e.message; resolve(-1); });
    term.on('close', resolve);
  });
  const now = db.prepare('SELECT status, pid FROM runs WHERE id = ?').get(runId);
  if (now.status !== 'running') return log('info', 'Claude Code window closed');
  // The launcher records its own pid first thing; if it never did, the window never started.
  if (now.pid === process.pid) {
    log('error', `Could not open a terminal window (${err.trim().split('\n')[0] || `exit ${code}`}). Start the run yourself: bash ${script}`);
    return finish('failed', { error: 'no terminal window', start_with: `bash ${script}` });
  }
  // The window closed but the session never reported back: it ended early.
  finish('partial', { error: 'the Claude Code window closed before the run reported back' });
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
