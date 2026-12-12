import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { REPO_ROOT } from './db';

const run = promisify(execFile);

// Every write the UI makes goes through the same CLI the skills use.
export async function veyro(...args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, [join(REPO_ROOT, 'bin', 'veyro.mjs'), ...args], { cwd: REPO_ROOT, timeout: 60_000 });
  return stdout;
}
