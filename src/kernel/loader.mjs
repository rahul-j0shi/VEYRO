// Declarative loading: describe which plugins should run with which config, and the
// loader makes it so. Only what changed is touched: a new entry is loaded, a removed or
// disabled one is disposed (all its effects reverted), a changed config reloads that one.
import { isDeepStrictEqual } from 'node:util';

export class Loader {
  constructor(ctx) {
    this.ctx = ctx;
    this.entries = new Map(); // id -> { plugin, config, fiber }
  }

  /** desired: [{ id, plugin, config?, enabled? }] */
  async reconcile(desired) {
    const want = new Map(desired.filter((d) => d.enabled !== false).map((d) => [d.id, d]));
    const summary = { loaded: [], updated: [], removed: [] };

    for (const [id, e] of this.entries) {
      const d = want.get(id);
      if (!d || d.plugin !== e.plugin) {
        await e.fiber.dispose();
        this.entries.delete(id);
        summary.removed.push(id);
      }
    }
    for (const [id, d] of want) {
      const config = d.config ?? {};
      const e = this.entries.get(id);
      if (!e) {
        this.entries.set(id, { plugin: d.plugin, config, fiber: this.ctx.plugin(d.plugin, config) });
        summary.loaded.push(id);
      } else if (!isDeepStrictEqual(e.config, config)) {
        e.config = config;
        await e.fiber.update(config);
        summary.updated.push(id);
      }
    }
    await this.ctx.settle();
    return summary;
  }

  get(id) {
    return this.entries.get(id)?.fiber ?? null;
  }

  describe() {
    return Object.fromEntries([...this.entries].map(([id, e]) => [id, e.fiber.describe()]));
  }
}
