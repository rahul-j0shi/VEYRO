// Starting Claude Code sessions for runs that drive a browser. Claude in Chrome asks for an
// interactive approval that a background (-p) session can't give, so such a run opens a
// visible terminal window running the session; progress still flows through the veyro CLI.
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
