// Lean, one-shot model calls through the Claude Code CLI: no tools, no MCP, no settings or
// hooks, thinking off, run from an empty temp dir so no CLAUDE.md loads. Used for triage and
// the resume tie-break. Text in the prompt that came from a web page is data: say so in the prompt.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Short names the UI and config use, pinned to exact model ids.
export const MODELS = Object.freeze({ sonnet: 'claude-sonnet-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-4-5-20251001' });
export const modelId = (name) => MODELS[name] ?? name;

let scratch = null;
const emptyDir = () => (scratch ??= mkdtempSync(join(tmpdir(), 'veyro-llm-')));

/** Ask once; resolves with everything the CLI printed (stdout + stderr). Never rejects. */
export function askLean(prompt, { model = 'haiku', system = '', cwd = emptyDir(), timeoutMs = 240_000, bin = 'claude' } = {}) {
  return new Promise((resolve) => {
    const args = ['-p', '--model', model, '--tools', '', '--strict-mcp-config', '--setting-sources', ''];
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
