#!/usr/bin/env node
// Detached worker for one UI-started run: node pipelines/agent-worker.mjs <run id>
// Streams progress into run_events and closes the run when done.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { openDb, finishRun } from '../db/index.mjs';
import { logEvent } from '../domain/inbox/index.mjs';
import { doctor } from '../libs/platform-doctor/index.mjs';
import { loadConnectors } from '../connectors/registry.mjs';
import { checkPrompt } from '../libs/platform-signin/index.mjs';
import { resolvePlaybook } from '../domain/flows/index.mjs';
import { DATA_DIR, REPO_ROOT } from '../config/paths.mjs';
import { loadConfig } from '../config/index.mjs';
import { modelId, shq, terminalEnv, openTerminal, claudeArgs, claudeEnv } from '../libs/platform-agent/index.mjs';
import { parseStreamLine, initialState } from './run-stream.mjs';

loadEnv({ path: join(REPO_ROOT, '.env'), quiet: true });
const runId = Number(process.argv[2]);
const db = openDb();
const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId);
const params = JSON.parse(run?.params_json ?? '{}');
const log = (level, text) => logEvent(db, runId, level, text);

function finish(status, summary = {}) {
  const current = db.prepare('SELECT status, summary_json FROM runs WHERE id = ?').get(runId);
  if (current?.status !== 'running') {
    // Closed already (by the session's own "run finish", or by Stop): keep that result, add what only the worker knows.
    const { error, ...facts } = summary;
    db.prepare('UPDATE runs SET summary_json = ? WHERE id = ?').run(JSON.stringify({ ...facts, ...JSON.parse(current?.summary_json ?? '{}') }), runId);
    return;
  }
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
const RUN_RULES = (id) => `This session was opened from the VEYRO web UI as run ${id}. The user may be watching the UI rather than this window, so route everything through VEYRO:
- Report progress after each board, each application and each skip: node bin/veyro.mjs log "<one line>"
- When you need the user (signed out of a board, a CAPTCHA, a required consent tick, a required question the answer bank does not cover, a value that is ASK in their profile), pause with:
  node bin/veyro.mjs ask '{"kind":"action"|"question","text":"<what to do or answer>","connector":"<board>","url":"<page>","save_to":"bank" or "me:<dotted.path>"}' --wait 600
  Exit 0: use the printed answer (or continue after an action). Exit 3: skip that item and move on.
- Never use a blanket workaround for a gate, cap, kill switch, CAPTCHA or consent tick.
- When done: node bin/veyro.mjs run finish ${id} ok '<json summary>', end with a short report, and tell the user they can close this window (/exit).`;

// Headless runs: no window, so questions and progress go through VEYRO's MCP tools, and any
// permission Claude Code needs comes to the Inbox through mcp__veyro__approve.
const HEADLESS_RULES = (id) => `This session was started from the VEYRO web UI as run ${id}, in the background. Nobody is watching a terminal.
- Report progress after each board, each application and each skip with the mcp__veyro__log tool (one line).
- When you need the user (signed out of a board, a CAPTCHA, a required consent tick, a required question the answer bank does not cover, a value that is ASK in their profile), call the mcp__veyro__ask tool: kind "action" for something to do, "question" for an answer, with connector, url and save_to ("bank" or "me:<dotted.path>") when they apply. It waits for the user. "skipped" means skip that item and move on.
- Permission requests reach the user in VEYRO's Inbox automatically; if one is denied, skip that step and carry on.
- Never use a blanket workaround for a gate, cap, kill switch, CAPTCHA or consent tick, and never read or print credentials.
- When done: node bin/veyro.mjs run finish ${id} ok '<json summary>', then end with a short report.`;

// The playbook each board's flow follows this run: the user's own version where there is one.
async function playbookLines(boards, flow) {
  const all = await loadConnectors();
  const lines = boards.map((b) => {
    const r = all.get(b) && resolvePlaybook(all.get(b), flow);
    return r ? `- ${b}: ${r.path}${r.source === 'yours' ? " (the user's own version: follow it over the skill's defaults)" : ''}` : null;
  }).filter(Boolean);
  return lines.length ? `Playbook per board:\n${lines.join('\n')}` : '';
}

async function agentPrompt(id) {
  if (run.pipeline === 'logins') {
    const all = [...(await loadConnectors()).values()].filter((c) => c.requiresLogin);
    const pick = params.boards?.length ? all.filter((c) => params.boards.includes(c.id)) : all;
    return `Run id ${id}: a sign-in check. Do not search, apply or message anything.\n\n${checkPrompt(pick.map((c) => ({ id: c.id, url: c.loginCheckUrl ?? c.loginUrl })))}`;
  }
  if (run.pipeline === 'find') {
    const c = (await loadConnectors()).get(params.connector);
    const playbook = (c && resolvePlaybook(c, 'find')?.path) ?? `connectors/${params.connector}/flows/board.md`;
    return `Use the veyro-find skill (.claude/skills/veyro-find/SKILL.md), section "Board scan", for the board "${params.connector}".
Run id ${id}. Read ${playbook} for how to search it.
This is a scan: search, read, judge and record. Never apply, claim, message or connect.`;
  }
  if (run.pipeline === 'apply') {
    return `Use the veyro-apply skill (.claude/skills/veyro-apply/SKILL.md).
This apply run already exists: run id ${id}, cap ${params.cap} per board, dry run: ${params.dryRun ? 'YES (fill forms, never click the final Submit)' : 'no'}.
Do NOT call "veyro run start"; use run ${id} in every claim.
Boards, in this order: ${params.boards.join(', ')}.
${await playbookLines(params.boards, 'apply')}
For each board, first check you are signed in (Step 0, "Signed in?"): record it with "veyro login set <board> in|out", and when
signed out ask the user to sign in (kind "action") before moving on. Then do Step 2's one pass:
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
  'Bash(node src/engine/check-liveness.mjs *)',
  'Bash(node src/engine/fetch-jd.mjs *)',
  'Bash(node src/engine/posting-guard.mjs *)',
  'Bash(node src/engine/confirm-at-employer.mjs *)',
  'Write(./exports/**)',
  'mcp__claude-in-chrome',
  'mcp__playwright',
];
// Headless: Claude in Chrome is approved once per run in the Inbox instead of up front,
// and VEYRO's own log/ask tools need no approval.
const HEADLESS_ALLOWED = [...ALLOWED.filter((t) => t !== 'mcp__claude-in-chrome'), 'mcp__veyro__log', 'mcp__veyro__ask'];
// Never, whatever is approved: credentials and Claude Code's own sign-in.
const DENIED = ['Read(./.env)', 'Read(./.env.*)', 'Read(~/.claude/**)', 'Edit(./.env)', 'Bash(claude auth *)', 'Bash(claude setup-token*)', 'Bash(cat .env*)'];

// Every site this run will drive in Chrome, so all approvals can be asked for at once, up front.
// A connector lists extra hosts it needs approved in its descriptor (site.approvals).
async function sitesFor() {
  const all = await loadConnectors();
  const url = (id) => all.get(id)?.loginCheckUrl ?? all.get(id)?.loginUrl;
  let ids = [];
  if (run.pipeline === 'apply') ids = params.boards ?? [];
  else if (run.pipeline === 'find') ids = [params.connector];
  else if (run.pipeline === 'reachout') ids = [...all.values()].filter((c) => c.steps.includes('send') && c.kind !== 'channel').map((c) => c.id);
  else if (run.pipeline === 'logins') ids = params.boards?.length ? params.boards : [...all.values()].filter((c) => c.requiresLogin).map((c) => c.id);
  const sites = ids.map(url).filter(Boolean);
  for (const id of ids) sites.push(...(all.get(id)?.descriptor.site.approvals ?? []));
  return [...new Set(sites)];
}

const permissionsFirst = (sites) => `Step 0, before anything else: permissions up front. The user is at the window now and won't be later.
Open ONE tab and visit each of these sites in turn, waiting a few seconds on each, without doing anything there,
so every Claude in Chrome approval comes up now, together:
${sites.map((s) => `- ${s}`).join('\n')}
Then: node bin/veyro.mjs log "Permissions done; working unattended now", and start the task below in the same tab.
If a site is refused, skip it for this run and say so in the report.

`;

// Pinned models: the UI picks a name, the run gets an exact model and effort.
// Sonnet 5 at medium effort for applying and outreach (notes need thought; clicking forms doesn't need more).
// The default model and effort come from veyro.config.yml (agent.model, agent.effort).
const modelFor = () => modelId(params.model ?? loadConfig().agent.model);
const effortFor = () => params.effort ?? (run.pipeline === 'logins' ? 'low' : loadConfig().agent.effort);

// Claude in Chrome asks for an interactive approval that a background (-p) session can't give,
// so an agent run opens a visible Claude Code window running the same skill. Progress, questions
// and gates still go through bin/veyro.mjs, so the UI follows the run as before.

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

const needsChromeFor = (pipeline) => ['apply', 'reachout', 'find', 'logins'].includes(pipeline);

async function headlessRun(dir, sites) {
  const cfg = loadConfig().runs;
  const chrome = needsChromeFor(run.pipeline);
  const rules = join(dir, 'rules.txt');
  writeFileSync(rules, HEADLESS_RULES(runId));
  const mcp = join(dir, 'mcp.json');
  writeFileSync(mcp, JSON.stringify({
    mcpServers: { veyro: { type: 'stdio', command: process.execPath, args: [join(REPO_ROOT, 'src', 'pipelines', 'veyro-mcp.mjs')], env: { VEYRO_RUN: String(runId), ...(process.env.VEYRO_DB ? { VEYRO_DB: process.env.VEYRO_DB } : {}) } } },
  }));
  db.prepare('UPDATE runs SET launcher = ?, params_json = ? WHERE id = ?').run('headless', JSON.stringify({ ...params, sites }), runId);

  const args = claudeArgs({
    prompt: params.resume
      ? `Continue the task where you left off. It continues as run ${runId} (it was run ${params.resumedFrom}): use run ${runId} from now on, in every claim and in "run finish".`
      : await agentPrompt(runId),
    model: modelFor(), effort: effortFor(), chrome,
    rulesFile: rules, mcpConfig: mcp, allowed: HEADLESS_ALLOWED, denied: DENIED,
    maxTurns: cfg['max-turns'], maxBudgetUsd: cfg['max-budget-usd'], resume: params.resume ?? null,
  });
  log('info', `Pre-flight passed; Claude Code is running in the background.${chrome ? ' The first time it uses Chrome, it asks for your yes in the Inbox.' : ''}`);
  const child = spawn(process.env.VEYRO_CLAUDE_BIN || 'claude', args, { cwd: REPO_ROOT, env: claudeEnv(process.env, { VEYRO_RUN: String(runId) }), stdio: ['ignore', 'pipe', 'pipe'] });

  let state = initialState();
  let stopping = false;
  const stopChild = (why) => {
    if (stopping) return;
    stopping = true;
    if (why) log('warn', why);
    child.kill('SIGINT');
    setTimeout(() => child.kill('SIGTERM'), 10_000).unref();
  };
  process.removeAllListeners('SIGTERM');
  process.on('SIGINT', () => stopChild());
  process.on('SIGTERM', () => stopChild());

  child.on('error', (e) => log('error', `Could not start Claude Code (${e.message}). Is it installed and on your PATH?`));
  const code = await stream(child, (line) => {
    const r = parseStreamLine(line, state);
    const wasInit = !state.sessionId && r.state.sessionId;
    state = r.state;
    for (const e of r.events) log(e.level, e.text);
    if (wasInit) {
      db.prepare('UPDATE runs SET session_id = ? WHERE id = ?').run(state.sessionId, runId);
      if (chrome && state.chrome !== 'connected') {
        stopChild(`Claude in Chrome isn't connected (${state.chrome}). It needs Claude Code signed in with a Claude account (not an API key), the Claude in Chrome extension on the same account, and Chrome open. Settings → Setup shows which part is missing; runs.launcher: terminal in veyro.config.yml opens a window instead.`);
      }
    }
  }, 'warn');

  if (state.costUsd != null) db.prepare('UPDATE runs SET cost_usd = ? WHERE id = ?').run(state.costUsd, runId);
  const summary = { session: state.sessionId, turns: state.turns, cost_usd: state.costUsd, denied: state.denials.length ? state.denials : undefined };
  const latest = JSON.parse(db.prepare('SELECT params_json FROM runs WHERE id = ?').get(runId)?.params_json ?? '{}');
  if (latest.pause) return finish('partial', { ...summary, paused: true });
  if (stopping && !state.ended) return finish('failed', { ...summary, error: 'stopped before Claude Code finished' });
  if (!state.ended) return finish('failed', { ...summary, error: `Claude Code exited (${code}) without a result` });
  return finish(state.isError ? 'failed' : 'ok', state.isError ? { ...summary, error: state.result ?? 'Claude Code reported an error' } : summary);
}

async function agentRun() {
  const needsChrome = needsChromeFor(run.pipeline);
  log('info', 'Pre-flight checks');
  // VEYRO_TEST_SKIP_PREFLIGHT: the worker tests run without Chrome or Claude Code installed.
  const pre = process.env.VEYRO_TEST_SKIP_PREFLIGHT ? { checks: [] } : doctor(db, { chrome: needsChrome });
  for (const c of pre.checks.filter((x) => x.level !== 'ok')) log(c.level === 'error' ? 'error' : 'warn', `${c.label}: ${c.detail}${c.fix ? ` → ${c.fix}` : ''}`);
  const needed = run.pipeline === 'logins' ? ['claude', 'auth', 'chrome', 'extension'] : ['claude', 'auth', 'chrome', 'extension', 'profile', 'resumes', 'kill'];
  const blocking = pre.checks.filter((c) => (c.level === 'error' && needed.includes(c.id)) || (needsChrome && c.id === 'chrome-auth' && !c.ok));
  if (blocking.length) return finish('failed', { error: `pre-flight failed: ${blocking.map((c) => c.label).join(', ')}` });

  const dir = join(DATA_DIR, 'runs', String(runId));
  mkdirSync(dir, { recursive: true });
  const sites = await sitesFor();
  if ((params.launcher ?? loadConfig().runs.launcher) === 'headless') return headlessRun(dir, sites);
  db.prepare('UPDATE runs SET launcher = ? WHERE id = ?').run('terminal', runId);
  writeFileSync(join(dir, 'prompt.txt'), (sites.length ? permissionsFirst(sites) : '') + await agentPrompt(runId));
  writeFileSync(join(dir, 'sites.txt'), sites.join('\n'));
  writeFileSync(join(dir, 'rules.txt'), RUN_RULES(runId));
  const script = join(dir, 'run.sh');
  writeFileSync(script, launcher(dir), { mode: 0o755 });

  log('info', `Pre-flight passed; opening a Claude Code window. It asks for every approval first${sites.length ? ` (Chrome on ${sites.length} site${sites.length > 1 ? 's' : ''})` : ''}: approve them there, then it works on its own and reports here.`);
  const { code, err } = await openTerminal(script, { title: `VEYRO run ${runId}`, env: terminalEnv({ VEYRO_RUN: String(runId) }) });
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
