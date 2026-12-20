// veyro <command> [...]: the CLI that skills, the UI and people call.
// Each command group lives in commands/<group>.mjs; run `veyro` alone for the list.
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { REPO_ROOT } from '../config/paths.mjs';
import profile from './commands/profile.mjs';
import records from './commands/records.mjs';
import apply from './commands/apply.mjs';
import outreach from './commands/outreach.mjs';
import resume from './commands/resume.mjs';
import pipelines from './commands/pipelines.mjs';
import runs from './commands/runs.mjs';

loadEnv({ path: join(REPO_ROOT, '.env'), quiet: true });

const [cmd, ...argv] = process.argv.slice(2);

const commands = {
  ...profile(argv),
  ...records(argv),
  ...apply(argv),
  ...outreach(argv),
  ...resume(argv),
  ...pipelines(argv),
  ...runs(argv),
};

const run = commands[cmd];
if (!run) {
  console.log(`usage: veyro <${Object.keys(commands).join('|')}>`);
  process.exit(cmd ? 1 : 0);
}
try {
  await run(...argv);
} catch (err) {
  console.error(`veyro ${cmd}: ${err.message}`);
  if (process.env.VEYRO_DEBUG) console.error(err.stack);
  process.exit(1);
}
