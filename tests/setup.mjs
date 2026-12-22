// Loaded before every test file (npm test): tests never read the developer's own
// veyro.config.yml, so defaults are what the tests see, except that the boards that are off
// by default (their terms forbid automation) are turned on, as a user who opts in would,
// because many tests use them as sample boards.
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeFileSync } from 'node:fs';

if (!process.env.VEYRO_CONFIG) {
  process.env.VEYRO_CONFIG = join(tmpdir(), `veyro-test-config-${process.pid}.yml`);
  writeFileSync(process.env.VEYRO_CONFIG, 'connectors:\n  linkedin: { enabled: true }\n  naukri: { enabled: true }\n  indeed: { enabled: true }\n');
}
// Unit tests never read a developer's database, so their switches can't change which connectors
// load. The end-to-end tests read it on purpose.
if (!process.argv.some((a) => /[\\/]e2e[\\/]/.test(a))) process.env.VEYRO_DB ??= join(tmpdir(), `veyro-test-${process.pid}.db`);
