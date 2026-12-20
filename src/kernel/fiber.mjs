// A fiber is one loaded plugin: its config, its lifecycle state and the effects it made.
//
// Temporal composability: every effect a plugin makes (a service, an event listener, a
// child plugin, anything passed to ctx.effect) is stored with its inverse. Deactivating or
// disposing the fiber runs the inverses in reverse order, so nothing the plugin did outlives it.
//
// Spatial composability: a plugin lists the services it needs (`inject`). The fiber is
// active only while all of them exist; the root re-checks every fiber whenever a service
// appears or disappears (see Root.react in context.mjs).

export const STATES = Object.freeze({
  INACTIVE: 'inactive', // waiting for its injected services
  LOADING: 'loading',
  ACTIVE: 'active',
  UNLOADING: 'unloading',
  FAILED: 'failed', // apply() threw; stays down until update() or restart()
  DISPOSED: 'disposed',
});

export class KernelError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'KernelError';
    this.code = code;
  }
}

let seq = 0;

export class Fiber {
  constructor(root, parent, plugin, config) {
    this.uid = seq++;
    this.root = root;
    this.parent = parent;
    this.plugin = plugin;
    this.name = plugin?.name ?? (parent ? 'anonymous' : 'root');
    this.inject = plugin?.inject ?? [];
    this.optional = plugin?.optional ?? [];
    this.state = parent ? STATES.INACTIVE : STATES.ACTIVE;
    this.error = null;
    this.effects = []; // [{ label, dispose }]
    this.rawConfig = config;
    this.config = this.#validate(config);
    this.ctx = null; // set by Context
  }

  #validate(config) {
    if (!this.plugin?.Config) return config ?? {};
    try {
      return this.plugin.Config.validate(config ?? {});
    } catch (err) {
      this.error = err;
      this.state = STATES.FAILED;
      return config ?? {};
    }
  }

  get isRoot() {
    return !this.parent;
  }

  get isLive() {
    return this.state === STATES.ACTIVE || this.state === STATES.LOADING;
  }

  /** Services this fiber needs that are not there now (its own don't count). */
  missing() {
    return this.inject.filter((name) => {
      const s = this.root.services.get(name);
      return !s || s.owner === this;
    });
  }

  get satisfied() {
    return this.missing().length === 0;
  }

  addEffect(dispose, label = 'effect') {
    if (!this.isLive) throw new KernelError('INACTIVE_EFFECT', `${this.name}: can't add an effect while ${this.state}`);
    let done = false;
    const entry = { label, dispose: async () => {
      if (done) return;
      done = true;
      await dispose();
    } };
    this.effects.push(entry);
    return async () => {
      const i = this.effects.indexOf(entry);
      if (i >= 0) this.effects.splice(i, 1);
      await entry.dispose();
    };
  }

  async activate() {
    if (this.state !== STATES.INACTIVE) return;
    this.state = STATES.LOADING;
    this.root.emitInternal('fiber/state', this);
    try {
      const apply = typeof this.plugin === 'function' ? this.plugin : this.plugin.apply;
      await apply.call(this.plugin, this.ctx, this.config);
      this.state = STATES.ACTIVE;
    } catch (err) {
      this.error = err;
      await this.#revert();
      this.state = STATES.FAILED;
      this.root.emitInternal('fiber/error', this, err);
    }
    this.root.emitInternal('fiber/state', this);
  }

  async deactivate() {
    if (!this.isLive) return;
    this.state = STATES.UNLOADING;
    this.root.emitInternal('fiber/state', this);
    await this.#revert();
    this.state = STATES.INACTIVE;
    this.root.emitInternal('fiber/state', this);
  }

  async #revert() {
    const errors = [];
    while (this.effects.length) {
      const e = this.effects.pop();
      try {
        await e.dispose();
      } catch (err) {
        errors.push(err);
      }
    }
    for (const err of errors) this.root.emitInternal('fiber/error', this, err);
  }

  async dispose() {
    if (this.state === STATES.DISPOSED || this.isRoot) return;
    await this.deactivate();
    this.state = STATES.DISPOSED;
    this.root.fibers.delete(this);
    this.root.react();
    this.root.emitInternal('fiber/state', this);
  }

  /** New config: validate, then reload. A bad config leaves the fiber failed with the reason. */
  async update(config) {
    if (this.state === STATES.DISPOSED) throw new KernelError('DISPOSED', `${this.name} is disposed`);
    await this.deactivate();
    this.error = null;
    this.state = STATES.INACTIVE;
    this.rawConfig = config;
    this.config = this.#validate(config);
    this.root.react();
    await this.root.settle();
  }

  async restart() {
    return this.update(this.rawConfig);
  }

  /** A plain view for logs, `veyro doctor` and the UI. */
  describe() {
    return {
      name: this.name,
      state: this.state,
      missing: this.state === STATES.INACTIVE ? this.missing() : [],
      error: this.error ? String(this.error.message ?? this.error) : null,
      effects: this.effects.map((e) => e.label),
    };
  }
}
