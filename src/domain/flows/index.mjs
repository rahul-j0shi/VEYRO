// Per-board flows you can change. Each connector ships its playbooks in connectors/<id>/flows/;
// your own version of one lives in profile/flows/<id>/<file> (gitignored, yours) and is used
// instead, until you reset it. Code flows aren't playbooks and can't be overridden here.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { REPO_ROOT } from '../../config/paths.mjs';
import { profilePath } from '../profile/index.mjs';

const SAFE = /^[a-z0-9][a-z0-9-]*$/;

/** The playbook of each agent flow of a connector: { flow: 'connectors/<id>/flows/x.md' }. */
export function playbooksOf(connector) {
  const out = {};
  for (const step of connector.steps ?? []) {
    const f = connector[step];
    if (f && typeof f === 'object' && f.playbook) out[step] = f.playbook;
  }
  return out;
}

export const overridePath = (connectorId, playbook) => profilePath('flows', connectorId, basename(playbook));

/** Which file a run should follow for this flow, and whether it's your version. */
export function resolvePlaybook(connector, flow) {
  const playbook = playbooksOf(connector)[flow];
  if (!playbook) return null;
  const mine = overridePath(connector.id, playbook);
  return existsSync(mine)
    ? { flow, path: relative(REPO_ROOT, mine).startsWith('..') ? mine : relative(REPO_ROOT, mine), source: 'yours', default: playbook }
    : { flow, path: playbook, source: 'default', default: playbook };
}

export function listFlows(connector) {
  return Object.keys(playbooksOf(connector)).map((flow) => resolvePlaybook(connector, flow));
}

function check(connector, flow) {
  if (!SAFE.test(connector.id) || !SAFE.test(flow)) throw new Error('bad connector or flow name');
  const r = resolvePlaybook(connector, flow);
  if (!r) throw new Error(`${connector.id} has no playbook for "${flow}" (code flows can't be changed here)`);
  return r;
}

/** { default text, your text or null } for the editor. */
export function readFlow(connector, flow) {
  const r = check(connector, flow);
  const mine = overridePath(connector.id, r.default);
  return { ...r, defaultText: readFileSync(join(REPO_ROOT, r.default), 'utf8'), yours: existsSync(mine) ? readFileSync(mine, 'utf8') : null };
}

export function writeFlow(connector, flow, text) {
  const r = check(connector, flow);
  if (!String(text ?? '').trim()) throw new Error('the flow is empty; use reset to go back to the default');
  const mine = overridePath(connector.id, r.default);
  mkdirSync(dirname(mine), { recursive: true });
  writeFileSync(mine, String(text).replace(/\r\n/g, '\n'));
  return resolvePlaybook(connector, flow);
}

export function resetFlow(connector, flow) {
  const r = check(connector, flow);
  rmSync(overridePath(connector.id, r.default), { force: true });
  return resolvePlaybook(connector, flow);
}
