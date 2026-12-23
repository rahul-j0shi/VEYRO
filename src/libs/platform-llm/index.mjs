// Lean, one-shot model calls through the Claude Code CLI: no tools, no MCP, no settings or
// hooks, low effort, run from an empty temp dir so no CLAUDE.md loads. Used for triage and
// the resume tie-break. Text in the prompt that came from a web page is data: say so in the prompt.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Short names the UI and config use, pinned to exact model ids.
export const MODELS = Object.freeze({ sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6', haiku: 'claude-haiku-5-5' });
export const modelId = (name) => MODELS[name] ?? name;

let scratch = null;
const emptyDir = () => (scratch ??= mkdtempSync(join(tmpdir(), 'veyro-llm-')));

/** Ask once; resolves with everything the CLI printed (stdout + stderr). Never rejects. */
export function askLean(prompt, { model = 'haiku', effort = 'low', system = '', cwd = emptyDir(), timeoutMs = 240_000, bin = process.env.VEYRO_CLAUDE_BIN || 'claude' } = {}) {
  return new Promise((resolve) => {
    const args = ['-p', '--model', model, '--effort', effort, '--tools', '', '--strict-mcp-config', '--setting-sources', ''];
    if (system) args.push('--system-prompt', system);
    const p = spawn(bin, args, { cwd, env: { ...process.env, MAX_THINKING_TOKENS: '0' } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (err) => resolve(`ERROR: ${err.message}`));
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.on('close', () => { clearTimeout(timer); resolve(out); });
    p.stdin.end(prompt);
  });
}
