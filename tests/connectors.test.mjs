import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadConnectors } from '../src/connectors/registry.mjs';
import { isAgentStep, defineConnector, agent } from '../src/connectors/define.mjs';
import { REPO_ROOT } from '../src/config/paths.mjs';

test('every connector loads and every agent step has its playbook', async () => {
  const all = await loadConnectors();
  assert.ok(all.size >= 12);
  for (const c of all.values()) {
    for (const s of c.steps) {
      if (isAgentStep(c[s])) assert.ok(existsSync(join(REPO_ROOT, c[s].playbook)), `${c.id}.${s}: ${c[s].playbook} missing`);
    }
  }
});

test('contract rejects bad connectors', () => {
  assert.throws(() => defineConnector({ id: 'Bad Id', label: 'x', find() {} }), /kebab-case/);
  assert.throws(() => defineConnector({ id: 'empty', label: 'x' }), /implements no step/);
  assert.throws(() => defineConnector({ id: 'bad-step', label: 'x', find: 'nope' }), /function or agent/);
  assert.throws(() => agent({ playbook: 'x.md', actor: 'robot' }), /unknown agent actor/);
});
