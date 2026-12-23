// Starting Claude Code sessions for agent runs. By default a run is headless (claudeArgs below):
// Claude Code runs in the background, its stream feeds the Runs page and its permission prompts
// go to the Inbox. runs.launcher: terminal keeps the older way, a visible terminal window
// (openTerminal), for machines where Claude in Chrome won't connect to a background session.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { MODELS, modelId } from '../platform-llm/index.mjs';

export { MODELS, modelId };

/** Quote one value for bash. */
export const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;

/** Environment a desktop terminal needs when started from a background process. */
export function terminalEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  env.DISPLAY ??= ':0';
  const bus = `/run/user/${process.getuid?.() ?? 1000}/bus`;
  if (!env.DBUS_SESSION_BUS_ADDRESS && existsSync(bus)) env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${bus}`;
  return env;
}

/** Open a terminal window running `bash script` and wait for it to close. Resolves { code, err }. */
export function openTerminal(script, { title = 'VEYRO', env = terminalEnv(), terminal = 'gnome-terminal' } = {}) {
  return new Promise((resolve) => {
    const term = spawn(terminal, ['--wait', `--title=${title}`, '--', 'bash', script], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    term.stderr.on('data', (d) => { err += d; });
    term.on('error', (e) => { err += e.message; resolve({ code: -1, err }); });
    term.on('close', (code) => resolve({ code, err }));
  });
}

// ---- headless Claude Code ----
// VEYRO runs the official, unmodified `claude` binary with whatever sign-in the user set up for it
// (a Claude account or an API key). It never adds, reads or passes on a credential.

// What the Claude Code process must not inherit: VEYRO's own mail credentials (the veyro CLI reads
// them from .env itself when a step needs them). The user's Claude Code sign-in is left alone.
const NOT_FOR_CLAUDE = /^(GMAIL_|VEYRO_SECRET_)/;

/** The environment for a headless Claude Code run: the user's own, minus VEYRO's secrets. */
export function claudeEnv(env = process.env, extra = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!NOT_FOR_CLAUDE.test(k)) out[k] = v;
  return { ...out, ...extra };
}

// What a run works with. Every tool, plugin, MCP server and skill a session loads is re-read on every
// turn, so a lean run loads the repo's own settings and these tools only, plus Claude in Chrome and
// VEYRO's MCP server. runs.inherit-setup: true brings back everything the user's Claude Code has.
const LEAN = ['--strict-mcp-config', '--setting-sources', 'project', '--disable-slash-commands', '--tools', 'Bash,Read,Write,Grep,Glob,ToolSearch'];

/** Arguments for `claude -p` streaming JSON, with VEYRO's MCP server answering permission prompts. */
export function claudeArgs({ prompt, model, effort, chrome = false, lean = false, rulesFile, mcpConfig, allowed = [], denied = [], maxTurns, maxBudgetUsd = null, resume = null }) {
  const a = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
  if (resume) a.push('--resume', resume);
  if (model) a.push('--model', model);
  if (effort) a.push('--effort', effort);
  if (chrome) a.push('--chrome');
  if (lean) a.push(...LEAN);
  if (rulesFile) a.push('--append-system-prompt-file', rulesFile);
  if (mcpConfig) a.push('--mcp-config', mcpConfig, '--permission-prompt-tool', 'mcp__veyro__approve');
  if (allowed.length) a.push('--allowedTools', ...allowed);
  if (denied.length) a.push('--disallowedTools', ...denied);
  if (maxTurns) a.push('--max-turns', String(maxTurns));
  if (maxBudgetUsd) a.push('--max-budget-usd', String(maxBudgetUsd));
  return a;
}
