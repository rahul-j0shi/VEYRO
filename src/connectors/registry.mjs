import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../config/paths.mjs';

const CONNECTORS_DIR = join(REPO_ROOT, 'connectors');

let cache = null;

export async function loadConnectors() {
  if (cache) return cache;
  const out = new Map();
  for (const dir of readdirSync(CONNECTORS_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = join(CONNECTORS_DIR, dir.name, 'connector.mjs');
    if (!existsSync(file)) continue;
    const mod = await import(pathToFileURL(file).href);
    const c = mod.default;
    if (!c?.id) throw new Error(`${file}: default export is not a connector`);
    if (out.has(c.id)) throw new Error(`duplicate connector id "${c.id}"`);
    out.set(c.id, c);
  }
  cache = out;
  return out;
}

export async function connectorsFor(step) {
  return [...(await loadConnectors()).values()].filter((c) => c.steps.includes(step));
}

export async function getConnector(id) {
  const c = (await loadConnectors()).get(id);
  if (!c) throw new Error(`unknown connector "${id}"`);
  return c;
}
