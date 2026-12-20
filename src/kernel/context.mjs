// The context: services, events and plugins, after Cordis (see docs/architecture.md).
//
//   const ctx = new Context();
//   ctx.set('db', db);                              // provide a service
//   ctx.plugin({ name: 'gmail', inject: ['mail'], apply(ctx) { ... } });
//   await ctx.settle();                             // wait for plugins to (de)activate
//
// Inside a plugin, everything done through its ctx is an effect of that plugin and is
// reverted when the plugin unloads: ctx.set, ctx.on, ctx.plugin, ctx.effect.
import { Fiber, KernelError, STATES } from './fiber.mjs';

class Root {
  constructor() {
    this.services = new Map(); // name -> { value, owner: Fiber }
    this.listeners = new Map(); // event -> [{ fn, fiber }]
    this.fibers = new Set();
    this.queue = Promise.resolve();
    this.scheduled = false;
  }

  /** Re-check every fiber against the services that exist now. Coalesced and serialised. */
  react() {
    if (this.scheduled) return;
    this.scheduled = true;
    this.queue = this.queue.then(async () => {
      this.scheduled = false;
      let changed = true;
      while (changed) {
        changed = false;
        for (const f of [...this.fibers]) {
          if (f.state === STATES.INACTIVE && f.satisfied) {
            await f.activate();
            changed = true;
          } else if (f.isLive && !f.isRoot && !f.satisfied) {
            await f.deactivate();
            changed = true;
          }
        }
      }
    });
  }

  async settle() {
    let last;
    do {
      last = this.queue;
      await last;
    } while (last !== this.queue || this.scheduled);
  }

  emitInternal(name, ...args) {
    for (const { fn } of this.listeners.get(`internal/${name}`) ?? []) {
      try {
        fn(...args);
      } catch {
        // an internal listener must never break a lifecycle transition
      }
    }
  }
}

export class Context {
  constructor(root = new Root(), fiber = null) {
    this.root = root;
    this.fiber = fiber ?? new Fiber(root, null, null, {});
    this.fiber.ctx = this;
    if (!fiber) root.fibers.add(this.fiber);
  }

  // ---- services (coeffects) ----

  /** Provide a service. Returns a disposer; the service also goes away when this plugin unloads. */
  set(name, value) {
    const existing = this.root.services.get(name);
    if (existing && existing.owner !== this.fiber) {
      throw new KernelError('SERVICE_CONFLICT', `service "${name}" is already provided by ${existing.owner.name}`);
    }
    const entry = { value, owner: this.fiber };
    this.root.services.set(name, entry);
    this.root.react();
    return this.fiber.addEffect(() => {
      if (this.root.services.get(name) === entry) {
        this.root.services.delete(name);
        this.root.react();
      }
    }, `service:${name}`);
  }

  get(name) {
    return this.root.services.get(name)?.value;
  }

  has(name) {
    return this.root.services.has(name);
  }

  /** Like get, but throws with a clear message when the service is missing. */
  need(name) {
    if (!this.has(name)) throw new KernelError('MISSING_SERVICE', `service "${name}" is not available`);
    return this.get(name);
  }

  // ---- events ----

  on(event, fn) {
    const list = this.root.listeners.get(event) ?? [];
    const entry = { fn, fiber: this.fiber };
    list.push(entry);
    this.root.listeners.set(event, list);
    return this.fiber.addEffect(() => {
      const cur = this.root.listeners.get(event) ?? [];
      const i = cur.indexOf(entry);
      if (i >= 0) cur.splice(i, 1);
    }, `on:${event}`);
  }

  /** Call every listener in order; returns their results. A throwing listener doesn't stop the others. */
  emit(event, ...args) {
    const out = [];
    for (const { fn } of [...(this.root.listeners.get(event) ?? [])]) {
      try {
        out.push(fn(...args));
      } catch (err) {
        this.root.emitInternal('listener/error', event, err);
      }
    }
    return out;
  }

  /** Await every listener; returns their results. */
  async parallel(event, ...args) {
    return Promise.all([...(this.root.listeners.get(event) ?? [])].map(({ fn }) => fn(...args)));
  }

  /** First listener result that isn't null, undefined or false. */
  bail(event, ...args) {
    for (const { fn } of [...(this.root.listeners.get(event) ?? [])]) {
      const r = fn(...args);
      if (r !== undefined && r !== null && r !== false) return r;
    }
    return undefined;
  }

  // ---- effects and plugins ----

  /**
   * Run a side effect now and keep its inverse. `execute` returns a disposer, an array of
   * disposers, or nothing. Returns a disposer that undoes it early.
   */
  effect(execute, label = 'effect') {
    const result = execute();
    const disposers = (Array.isArray(result) ? result : [result]).filter((d) => typeof d === 'function');
    return this.fiber.addEffect(async () => {
      for (const d of disposers.reverse()) await d();
    }, label);
  }

  /**
   * Load a plugin under this context. A plugin is a function (ctx, config) or an object
   * { name, inject?, Config?, apply(ctx, config) }. Returns its fiber.
   */
  plugin(plugin, config = {}) {
    if (!plugin || (typeof plugin !== 'function' && typeof plugin.apply !== 'function')) {
      throw new KernelError('BAD_PLUGIN', 'a plugin is a function or an object with apply()');
    }
    const fiber = new Fiber(this.root, this.fiber, plugin, config);
    fiber.ctx = new Context(this.root, fiber);
    this.root.fibers.add(fiber);
    // The child is an effect of its parent: unloading the parent disposes it.
    if (!this.fiber.isRoot) this.fiber.addEffect(() => fiber.dispose(), `plugin:${fiber.name}`);
    this.root.react();
    return fiber;
  }

  /** Run `fn` only while the listed services exist (sugar for an anonymous plugin). */
  inject(names, fn) {
    return this.plugin({ name: `inject(${names.join(',')})`, inject: names, apply: fn });
  }

  /** Wait until every plugin has finished activating or deactivating. */
  settle() {
    return this.root.settle();
  }

  /** Every loaded plugin with its state, for diagnostics. */
  fibers() {
    return [...this.root.fibers].filter((f) => !f.isRoot).map((f) => f.describe());
  }

  /** Unload everything, newest first. */
  async dispose() {
    for (const f of [...this.root.fibers].reverse()) await f.dispose();
    await this.settle();
  }
}

export { STATES, KernelError };
