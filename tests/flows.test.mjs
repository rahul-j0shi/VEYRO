import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a board flow can be replaced by your own version and reset to the default', async () => {
  process.env.VEYRO_PROFILE = mkdtempSync(join(tmpdir(), 'veyro-profile-'));
  const { loadConnectors } = await import('../src/connectors/registry.mjs');
  const { listFlows, readFlow, writeFlow, resetFlow, resolvePlaybook } = await import(`../src/domain/flows/index.mjs?${Date.now()}`);
  const naukri = (await loadConnectors()).get('naukri');
  assert.deepEqual(listFlows(naukri).map((f) => [f.flow, f.source]), [['find', 'default'], ['apply', 'default']]);
  const before = readFlow(naukri, 'apply');
  assert.ok(before.defaultText.length > 100);
  assert.equal(before.yours, null);

  const r = writeFlow(naukri, 'apply', '# My Naukri steps\n');
  assert.equal(r.source, 'yours');
  assert.ok(existsSync(join(process.env.VEYRO_PROFILE, 'flows', 'naukri', 'board.md')));
  assert.equal(readFlow(naukri, 'apply').yours, '# My Naukri steps\n');
  assert.equal(resolvePlaybook(naukri, 'find').source, 'yours'); // find and apply share board.md

  assert.equal(resetFlow(naukri, 'apply').source, 'default');
  assert.throws(() => writeFlow(naukri, 'apply', '   '), /empty/);
  assert.throws(() => readFlow(naukri, 'people'), /no playbook/);
});
