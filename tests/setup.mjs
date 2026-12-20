// Loaded before every test file (npm test): tests never read the developer's own
// veyro.config.yml, so defaults are what the tests see.
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.VEYRO_CONFIG ??= join(tmpdir(), 'veyro-test-no-config.yml');
