// VEYRO's kernel: a small runtime for composable plugins, following the Cordis paradigm of
// spatiotemporal composability (arXiv 2608.25512):
//   - temporal: removing a plugin reverts every effect it made (services, listeners, children)
//   - spatial: a plugin declares the services it needs and runs only while they exist
// The API mirrors Cordis's shape (ctx.plugin, inject, ctx.set/get, ctx.effect, ctx.on), so
// switching to the cordis package later would replace this folder, not the plugins.
export { Context, STATES, KernelError } from './context.mjs';
export { Fiber } from './fiber.mjs';
export { Loader } from './loader.mjs';
export { schema, SchemaError } from './schema.mjs';

/** Identity helper that documents a plugin's shape and checks it early. */
export function definePlugin(plugin) {
  if (!plugin?.name || typeof plugin.apply !== 'function') throw new Error('definePlugin needs { name, apply(ctx, config) }');
  if (plugin.inject && !Array.isArray(plugin.inject)) throw new Error(`plugin ${plugin.name}: inject must be a list of service names`);
  return Object.freeze({ inject: [], ...plugin });
}
