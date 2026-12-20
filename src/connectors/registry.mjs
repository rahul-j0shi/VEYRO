// Finds every connector in connectors/*/index.mjs and loads it as a kernel plugin.
// A connector is "active" when it is on (the switch in Settings → Connectors, else
// veyro.config.yml, else its own default: off when its terms forbid automated use) and the
// services it injects exist; pipelines and the CLI only ever see active connectors.
import { readdirSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_DB_PATH } from '../db/index.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../config/paths.mjs';
import { loadConfig, connectorConfig } from '../config/index.mjs';
import { Context, Loader } from '../kernel/index.mjs';
import { mailPlugin, MAIL_MISSING } from '../libs/platform-mail/index.mjs';
import * as signin from '../libs/platform-signin/index.mjs';
import * as budgets from '../domain/budgets/index.mjs';

const CONNECTORS_DIR = join(REPO_ROOT, 'connectors');

// Why a service is missing, for messages about inactive connectors.
const MISSING = { mail: MAIL_MISSING };

let booting = null;

/** Every connector folder's default export, by id (active or not). */
async function discover() {
  const out = new Map();
  for (const dir of readdirSync(CONNECTORS_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name.startsWith('_')) continue; // _template is not a connector
    const file = join(CONNECTORS_DIR, dir.name, 'index.mjs');
    if (!existsSync(file)) continue;
    const c = (await import(pathToFileURL(file).href)).default;
    if (!c?.id || !c.plugin) throw new Error(`${file}: default export is not a connector (use defineConnector)`);
    if (c.id !== dir.name) throw new Error(`${file}: connector id "${c.id}" must match its folder name`);
    if (out.has(c.id)) throw new Error(`duplicate connector id "${c.id}"`);
    out.set(c.id, c);
  }
  return out;
}

/** The on/off switches set in the UI (settings connector:<id> = on | off), read without migrating. */
export function connectorToggles(path = process.env.VEYRO_DB || DEFAULT_DB_PATH) {
  if (!existsSync(path)) return {};
  let db;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    return Object.fromEntries(db.prepare(`SELECT key, value FROM settings WHERE key LIKE 'connector:%'`).all().map((r) => [r.key.slice('connector:'.length), r.value]));
  } catch {
    return {};
  } finally {
    db?.close();
  }
}

const enabledFor = (c, config, toggles) => connectorConfig(c.id, config, { enabledByDefault: c.descriptor.enabledByDefault, toggles });

/** Boot the kernel once per process: platform services, then every enabled connector. */
export function boot({ config = loadConfig() } = {}) {
  booting ??= (async () => {
    const ctx = new Context();
    ctx.set('config', config);
    ctx.set('budgets', budgets);
    ctx.set('signin', signin);
    ctx.plugin(mailPlugin);
    const all = await discover();
    const loader = new Loader(ctx);
    const toggles = connectorToggles();
    await loader.reconcile([...all.values()].map((c) => ({ id: c.id, plugin: c.plugin, ...enabledFor(c, config, toggles) })));
    return { ctx, loader, all, config, toggles };
  })();
  return booting;
}

/** Active connectors, by id. */
export async function loadConnectors() {
  const { ctx, all } = await boot();
  return new Map([...all.keys()].filter((id) => ctx.has(`connector:${id}`)).map((id) => [id, ctx.get(`connector:${id}`)]));
}

/** Every connector with its state: active, off (veyro.config.yml), inactive (a missing service) or failed. */
export async function connectorStates() {
  const { all, loader, config, toggles } = await boot();
  return [...all.values()].map((c) => {
    const on = enabledFor(c, config, toggles);
    if (!on.enabled) {
      const reason = on.source === 'switch' ? 'turned off in Settings → Connectors'
        : on.source === 'config' ? 'turned off in veyro.config.yml'
          : `off by default: ${c.label}'s terms forbid automated use${c.descriptor.terms.source ? ` (${c.descriptor.terms.source})` : ''}. Turn it on in Settings → Connectors if you accept the risk to your account.`;
      return { id: c.id, connector: c, state: 'off', reason, source: on.source };
    }
    const f = loader.get(c.id)?.describe();
    const reason = f?.error ?? (f?.missing?.length ? f.missing.map((m) => MISSING[m] ?? `needs the ${m} service`).join('; ') : null);
    return { id: c.id, connector: c, state: f?.state === 'active' ? 'active' : f?.state ?? 'inactive', reason, source: on.source };
  });
}

export async function connectorsFor(flow) {
  return [...(await loadConnectors()).values()].filter((c) => c.steps.includes(flow));
}

/** An active connector, or an error that says why it isn't available. */
export async function getConnector(id) {
  const active = (await loadConnectors()).get(id);
  if (active) return active;
  const s = (await connectorStates()).find((x) => x.id === id);
  if (!s) throw new Error(`unknown connector "${id}"`);
  throw new Error(`connector "${id}" is ${s.state}${s.reason ? `: ${s.reason}` : ''}`);
}

/**
 * A sync url -> connector id function built from every descriptor's site.hosts.
 * Unknown hosts go to "ats" (a company's own careers page).
 */
export async function urlRouter() {
  const { all } = await boot();
  const table = [...all.values()].flatMap((c) => (c.hosts ?? []).map((h) => [new RegExp(h), c.id]));
  return (url) => {
    let host;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return 'manual';
    }
    for (const [re, id] of table) if (re.test(host)) return id;
    return 'ats';
  };
}
