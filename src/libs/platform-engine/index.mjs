// Runs the engine's scripts (src/engine: scanners, liveness, CV rendering, ATS checks), each in
// its own process, from the engine folder and on the same profile folder as VEYRO.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ENGINE_DIR, PROFILE_DIR } from '../../config/paths.mjs';

export { ENGINE_DIR };

/**
 * Run one engine script: runEngine(['verify-ats.mjs', file, '--json']).
 * stdio 'inherit' streams its output (long scans); otherwise it is captured and returned.
 */
export function runEngine(args, { stdio = 'pipe', timeout, maxBuffer = 64 * 1024 * 1024, env = process.env } = {}) {
  const r = spawnSync('node', args, { cwd: ENGINE_DIR, encoding: 'utf8', stdio, timeout, maxBuffer, env: { ...env, VEYRO_PROFILE: resolve(PROFILE_DIR) } });
  return { status: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** Like runEngine, but throws with the script's own output when it fails. */
export function runEngineOrThrow(args, opts) {
  const r = runEngine(args, opts);
  if (r.status !== 0) throw new Error(`${args[0]} failed:\n${r.err || r.out}`);
  return r.out;
}
