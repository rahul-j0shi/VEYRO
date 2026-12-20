import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Context, Loader, definePlugin, schema, STATES } from '../src/kernel/index.mjs';

test('a plugin waits for its injected services and reverts when one goes away', async () => {
  const ctx = new Context();
  const log = [];
  const fiber = ctx.plugin(definePlugin({
    name: 'mailer',
    inject: ['mail'],
    apply(c) {
      log.push(`up:${c.get('mail')}`);
      c.effect(() => () => log.push('down'), 'cleanup');
    },
  }));
  await ctx.settle();
  assert.equal(fiber.state, STATES.INACTIVE);
  assert.deepEqual(fiber.describe().missing, ['mail']);

  const unset = ctx.set('mail', 'smtp');
  await ctx.settle();
  assert.equal(fiber.state, STATES.ACTIVE);
  assert.deepEqual(log, ['up:smtp']);

  await unset();
  await ctx.settle();
  assert.equal(fiber.state, STATES.INACTIVE);
  assert.deepEqual(log, ['up:smtp', 'down']);
});

test('disposing a plugin reverts every effect, newest first', async () => {
  const ctx = new Context();
  const order = [];
  const fiber = ctx.plugin({
    name: 'board',
    apply(c) {
      c.set('board.naukri', { id: 'naukri' });
      c.on('run:started', () => order.push('heard'));
      c.effect(() => () => order.push('first'));
      c.effect(() => () => order.push('second'));
      c.plugin({ name: 'child', apply: (cc) => cc.effect(() => () => order.push('child')) });
    },
  });
  await ctx.settle();
  ctx.emit('run:started');
  assert.ok(ctx.has('board.naukri'));
  await fiber.dispose();
  await ctx.settle();
  assert.equal(ctx.has('board.naukri'), false);
  ctx.emit('run:started');
  assert.deepEqual(order, ['heard', 'child', 'second', 'first']);
  assert.equal(fiber.state, STATES.DISPOSED);
});

test('a dependent plugin follows its provider up and down', async () => {
  const ctx = new Context();
  const provider = ctx.plugin({ name: 'platform-mail', apply: (c) => { c.set('mail', {}); } });
  const user = ctx.plugin({ name: 'gmail', inject: ['mail'], apply() {} });
  await ctx.settle();
  assert.equal(user.state, STATES.ACTIVE);
  await provider.dispose();
  await ctx.settle();
  assert.equal(user.state, STATES.INACTIVE);
});

test('two providers of one service conflict', async () => {
  const ctx = new Context();
  ctx.set('db', 1);
  const f = ctx.plugin({ name: 'other', apply: (c) => c.set('db', 2) });
  await ctx.settle();
  assert.equal(f.state, STATES.FAILED);
  assert.match(f.describe().error, /already provided/);
  assert.equal(ctx.get('db'), 1);
});

test('a failing apply reverts what it did and reports the error', async () => {
  const ctx = new Context();
  const f = ctx.plugin({ name: 'broken', apply(c) { c.set('half', true); throw new Error('boom'); } });
  await ctx.settle();
  assert.equal(f.state, STATES.FAILED);
  assert.equal(ctx.has('half'), false);
});

test('config is validated with defaults; a bad config fails the plugin with the reason', async () => {
  const ctx = new Context();
  const seen = [];
  const plugin = { name: 'p', Config: schema({ cap: { type: 'integer', min: 1, default: 10 } }), apply: (_c, cfg) => seen.push(cfg.cap) };
  ctx.plugin(plugin, {});
  const bad = ctx.plugin(plugin, { cap: 0 });
  await ctx.settle();
  assert.deepEqual(seen, [10]);
  assert.equal(bad.state, STATES.FAILED);
  assert.match(bad.describe().error, /cap must be at least 1/);
});

test('the loader only touches what changed', async () => {
  const ctx = new Context();
  const loads = [];
  const make = (name) => ({ name, apply: (c, cfg) => { loads.push(`${name}:${cfg.n ?? 0}`); c.effect(() => () => loads.push(`-${name}`)); } });
  const a = make('a');
  const b = make('b');
  const loader = new Loader(ctx);
  assert.deepEqual(await loader.reconcile([{ id: 'a', plugin: a }, { id: 'b', plugin: b }]), { loaded: ['a', 'b'], updated: [], removed: [] });
  const s = await loader.reconcile([{ id: 'a', plugin: a, config: { n: 1 } }, { id: 'b', plugin: b, enabled: false }]);
  assert.deepEqual(s, { loaded: [], updated: ['a'], removed: ['b'] });
  assert.deepEqual(loads, ['a:0', 'b:0', '-b', '-a', 'a:1']);
});

test('schema reports every problem at once', () => {
  const s = schema({ a: { type: 'number', required: true }, b: { type: 'enum', values: ['x'] }, c: { type: 'array', of: 'string', default: [] } });
  assert.throws(() => s.validate({ b: 'y' }), /a is required; b must be one of x/);
  assert.deepEqual(s.validate({ a: '3', extra: 1 }), { a: 3, c: [], extra: 1 });
});
