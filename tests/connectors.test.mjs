import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConnectors, connectorStates, urlRouter, getConnector } from '../src/connectors/registry.mjs';
import { isAgentStep, defineConnector, defineDescriptor, agent, FLOWS } from '../src/connectors/define.mjs';
import { Context } from '../src/kernel/index.mjs';
import { resolveBudget } from '../src/domain/budgets/index.mjs';
import { openDb } from '../src/db/index.mjs';
import { REPO_ROOT } from '../src/config/paths.mjs';

const folders = readdirSync(join(REPO_ROOT, 'connectors'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name);

test('every connector folder has a descriptor, an index, a README and its playbooks', async () => {
  const states = await connectorStates();
  assert.equal(states.length, folders.length);
  for (const id of folders) {
    for (const f of ['descriptor.mjs', 'index.mjs', 'README.md']) assert.ok(existsSync(join(REPO_ROOT, 'connectors', id, f)), `${id}/${f} missing`);
  }
  for (const { connector: c } of states) {
    for (const s of c.steps) {
      assert.ok(FLOWS.includes(s), `${c.id}: ${s} is not a flow`);
      if (isAgentStep(c[s])) assert.ok(existsSync(join(REPO_ROOT, c[s].playbook)), `${c.id}.${s}: ${c[s].playbook} missing`);
    }
  }
});

test('without Gmail credentials the gmail connector is inactive and says why', async () => {
  const active = await loadConnectors();
  assert.ok(active.size >= 12);
  if (!process.env.GMAIL_USER) {
    assert.equal(active.has('gmail'), false);
    await assert.rejects(getConnector('gmail'), /gmail" is inactive: Gmail is not set up/);
  }
});

test('urls route to the connector that claims their host; unknown hosts are company pages', async () => {
  const route = await urlRouter();
  assert.equal(route('https://www.naukri.com/job-listings-x'), 'naukri');
  assert.equal(route('https://www.workatastartup.com/jobs/1'), 'yc');
  assert.equal(route('https://in.linkedin.com/jobs/view/1'), 'linkedin');
  assert.equal(route('https://boards.greenhouse.io/acme/jobs/1'), 'ats');
  assert.equal(route('not a url'), 'manual');
});

test('a connector is a plugin: loading registers its limits, unloading reverts them', async () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 't.db'));
  const descriptor = defineDescriptor({ id: 'demo-board', label: 'Demo', flows: { find: 'code' }, budgets: { 'applications.per-day': 3 } });
  const c = defineConnector({ descriptor, adapter: { find: () => ({ newListings: 0 }) } });
  const ctx = new Context();
  const fiber = ctx.plugin(c.plugin);
  await ctx.settle();
  assert.equal(ctx.get('connector:demo-board'), c);
  assert.equal(resolveBudget(db, 'applications.per-day', 'demo-board').value, 3);
  await fiber.dispose();
  await ctx.settle();
  assert.equal(ctx.has('connector:demo-board'), false);
  assert.equal(resolveBudget(db, 'applications.per-day', 'demo-board').source, 'system default');
});

test('the connector template is a valid connector', async () => {
  const t = (await import('../connectors/_template/index.mjs')).default;
  assert.equal(t.id, 'example-board');
  assert.deepEqual(t.steps, ['find', 'apply']);
  assert.ok(existsSync(join(REPO_ROOT, t.find.playbook)));
});

test('the contract rejects bad descriptors and adapters', () => {
  assert.throws(() => defineDescriptor({ id: 'Bad Id', label: 'x', flows: { find: 'code' } }), /kebab-case/);
  assert.throws(() => defineDescriptor({ id: 'empty', label: 'x' }), /implements no flow/);
  assert.throws(() => defineDescriptor({ id: 'bad-flow', label: 'x', flows: { scrape: 'code' } }), /unknown flow "scrape"/);
  assert.throws(() => defineDescriptor({ id: 'bad-kind', label: 'x', kind: 'robot', flows: { find: 'code' } }), /unknown kind/);
  assert.throws(() => defineConnector({ descriptor: { id: 'no-code', label: 'x', flows: { find: 'code' } } }), /adapter has no find/);
  assert.throws(() => defineConnector({ descriptor: { id: 'extra', label: 'x', flows: { find: 'code' } }, adapter: { find() {}, apply() {} } }), /doesn't list that flow/);
  assert.throws(() => agent({ playbook: 'x.md', actor: 'robot' }), /unknown agent actor/);
});

test('boards whose terms forbid automation are off by default, and the switch decides over the config', async () => {
  const { connectorConfig } = await import('../src/config/index.mjs');
  const { default: linkedin } = await import('../connectors/linkedin/index.mjs');
  const { default: indeed } = await import('../connectors/indeed/index.mjs');
  const { default: instahyre } = await import('../connectors/instahyre/index.mjs');
  assert.equal(linkedin.descriptor.terms.automation, 'forbidden');
  assert.equal(linkedin.descriptor.enabledByDefault, false);
  assert.equal(instahyre.descriptor.enabledByDefault, true);
  assert.ok(!indeed.steps.includes('apply'), 'Indeed has no apply flow');
  const cfg = { connectors: {} };
  assert.equal(connectorConfig('linkedin', cfg, { enabledByDefault: false }).enabled, false);
  assert.equal(connectorConfig('linkedin', { connectors: { linkedin: { enabled: true } } }, { enabledByDefault: false }).enabled, true);
  const off = connectorConfig('linkedin', { connectors: { linkedin: { enabled: true } } }, { enabledByDefault: false, toggles: { linkedin: 'off' } });
  assert.deepEqual([off.enabled, off.source], [false, 'switch']);
  assert.equal(connectorConfig('naukri', cfg, { enabledByDefault: false, toggles: { naukri: 'on' } }).enabled, true);
});
