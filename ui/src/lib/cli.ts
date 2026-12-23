import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT } from './db';

// Every write the UI makes goes through the same CLI the skills use.
// Rejects with the CLI's one-line error message on a non-zero exit (3 = refused by a gate).
export function veyro(args: string[], input?: string, timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...args], { cwd: REPO_ROOT });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    let late = false;
    const timer = setTimeout(() => { late = true; child.kill(); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`veyro ${args[0]} could not start: ${e.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve(out);
      if (late) return reject(new Error(`veyro ${args[0]} took longer than ${Math.round(timeoutMs / 1000)}s and was stopped`));
      // exit 3 = a gate refused: the reasons are in the JSON on stdout
      let reasons = '';
      try {
        reasons = (JSON.parse(out).reasons ?? []).join('; ');
      } catch {
        // not JSON
      }
      reject(new Error(reasons || err.trim().replace(/^veyro \S+: /, '') || out.trim() || `veyro ${args[0]} exited ${code}`));
    });
    child.stdin.end(input ?? '');
  });
}

export async function veyroJson<T = unknown>(args: string[], input?: string, timeoutMs?: number): Promise<T> {
  return JSON.parse(await veyro(args, input, timeoutMs)) as T;
}
