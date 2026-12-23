// The connector contract: a descriptor (what a source is) plus an adapter (how its code
// flows work). Every source VEYRO talks to is one connector folder:
//
//   connectors/<id>/
//     descriptor.mjs   data only: id, label, kind, site, flows, budgets, config ...
//     adapter.mjs      optional: functions for the flows marked 'code'
//     flows/<name>.md  playbooks for the flows Claude runs (in Chrome or Playwright)
//     index.mjs        export default defineConnector({ descriptor, adapter })
//     README.md        what it does, its quirks, its status
//
// A connector is also a kernel plugin (src/kernel): loading it registers the connector as
// the service "connector:<id>" and its budget limits; unloading reverts both. It only loads
// while the services in descriptor.inject exist (gmail needs "mail", which exists only
// when Gmail credentials are set), and veyro.config.yml can turn it off.
import { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schema } from '../kernel/schema.mjs';
import { REPO_ROOT } from '../config/paths.mjs';
import { registerBoardBudgets } from '../domain/budgets/index.mjs';

// Flow vocabulary. Pipelines ask for "every connector with flow X", never for a source.
export const FLOWS = Object.freeze(['research', 'find', 'apply', 'people', 'draft', 'send']);
//   research  companies and founders           -> companies, people
//   find      job openings                      -> listings
//   apply     submit an application             -> applications (through the gates)
//   people    who to contact at a company       -> people, outreach leads
//   draft     write a message, unsent           -> outreach drafts
//   send      deliver a message                 -> outreach (through the gates)
export const KINDS = Object.freeze(['board', 'ats', 'directory', 'channel']);
export const STATUSES = Object.freeze(['stable', 'beta']);
export const AGENT_ACTORS = Object.freeze(['claude-in-chrome', 'playwright']);
export const RESUME_MODES = Object.freeze(['profile', 'per-application', 'attachment', 'none']);
// What a source's own terms say about automated use, as last read (terms.source, terms.checked):
//   allowed    a published API or feed meant to be read by programs
//   unclear    not checked, or the terms don't say
//   forbidden  the terms ban bots or automated access: the connector is off until the user turns it on
export const TERMS = Object.freeze(['allowed', 'unclear', 'forbidden']);
//   profile          the board uses the resume already on the user's profile (board_resume_sync)
//   per-application  each application uploads a file; the resume matcher picks which
//   attachment       attached to an email by a send flow
//   none             never sends a resume

const AGENT = Symbol('agent-flow');

/** A flow that Claude runs by following a playbook. */
export function agent({ playbook, actor = 'claude-in-chrome' }) {
  if (!playbook) throw new Error('agent flow needs a playbook path');
  if (!AGENT_ACTORS.includes(actor)) throw new Error(`unknown agent actor "${actor}"`);
  return Object.freeze({ [AGENT]: true, kind: 'agent', playbook, actor });
}

export const isAgentStep = (s) => Boolean(s && s[AGENT]);
export const isAgentFlow = isAgentStep;

const ID = /^[a-z0-9-]+$/;
const CARD_FIELDS = ['item', 'within', 'title', 'company', 'group', 'link', 'ref', 'url', 'date', 'detail']; // see cards.mjs
const DEFINED = new WeakSet();

/** Validate a descriptor and fill its defaults. Pure data: safe to read without running anything. */
export function defineDescriptor(d) {
  if (DEFINED.has(d)) return d;
  const where = `connector ${d?.id ?? '?'}`;
  if (!d?.id || !ID.test(d.id)) throw new Error(`connector id "${d?.id}" must be kebab-case`);
  if (!d.label) throw new Error(`${where}: missing label`);
  const kind = d.kind ?? 'board';
  if (!KINDS.includes(kind)) throw new Error(`${where}: unknown kind "${kind}" (${KINDS.join(', ')})`);
  const status = d.status ?? 'stable';
  if (!STATUSES.includes(status)) throw new Error(`${where}: unknown status "${status}"`);
  const resumeMode = d.resumeMode ?? 'none';
  if (!RESUME_MODES.includes(resumeMode)) throw new Error(`${where}: unknown resumeMode "${resumeMode}"`);
  const flows = {};
  for (const [name, f] of Object.entries(d.flows ?? {})) {
    if (!FLOWS.includes(name)) throw new Error(`${where}: unknown flow "${name}" (${FLOWS.join(', ')})`);
    if (f === 'code') flows[name] = 'code';
    else if (typeof f === 'string') flows[name] = { playbook: f, actor: 'claude-in-chrome' };
    else if (f?.playbook) flows[name] = { playbook: f.playbook, actor: f.actor ?? 'claude-in-chrome' };
    else throw new Error(`${where}: flow "${name}" must be 'code', a playbook path, or { playbook, actor }`);
    if (flows[name] !== 'code' && !AGENT_ACTORS.includes(flows[name].actor)) throw new Error(`unknown agent actor "${flows[name].actor}"`);
  }
  if (!Object.keys(flows).length) throw new Error(`${where}: implements no flow (${FLOWS.join(', ')})`);
  const site = Object.freeze({ home: null, login: null, signedInCheck: null, hosts: [], requiresLogin: false, ...(d.site ?? {}) });
  const terms = Object.freeze({ automation: 'unclear', source: null, checked: null, note: '', ...(d.terms ?? {}) });
  if (!TERMS.includes(terms.automation)) throw new Error(`${where}: terms.automation must be one of ${TERMS.join(', ')}`);
  if (d.cards) {
    const odd = Object.keys(d.cards).filter((k) => !CARD_FIELDS.includes(k));
    if (!d.cards.item || odd.length) throw new Error(`${where}: cards needs an item selector${odd.length ? `, and doesn't know ${odd.join(', ')}` : ''} (${CARD_FIELDS.join(', ')})`);
  }
  const enabledByDefault = d.enabledByDefault ?? terms.automation !== 'forbidden';
  const out = Object.freeze({ inject: [], budgets: {}, config: {}, notes: '', cards: null, ...d, kind, status, resumeMode, flows: Object.freeze(flows), site, terms, enabledByDefault });
  DEFINED.add(out);
  return out;
}

/**
 * Build a connector from its descriptor and adapter. The result keeps the shape the
 * pipelines and CLI use (id, label, steps, one property per flow, login fields) and
 * carries its kernel plugin. Pass `base: import.meta.url` from the connector's index.mjs so
 * playbook paths resolve against the connector's own folder.
 */
export function defineConnector({ descriptor, adapter = {}, base: baseUrl }) {
  const d = defineDescriptor(descriptor);
  const base = baseUrl ? relative(REPO_ROOT, dirname(fileURLToPath(baseUrl))) : `connectors/${d.id}`;
  const flows = {};
  for (const [name, f] of Object.entries(d.flows)) {
    if (f === 'code') {
      if (typeof adapter[name] !== 'function') throw new Error(`connector ${d.id}: flow "${name}" is code but the adapter has no ${name}()`);
      flows[name] = adapter[name].bind(adapter);
    } else {
      flows[name] = agent({ playbook: `${base}/${f.playbook}`, actor: f.actor });
    }
  }
  for (const k of Object.keys(adapter)) {
    if (typeof adapter[k] === 'function' && FLOWS.includes(k) && !d.flows[k]) throw new Error(`connector ${d.id}: adapter has ${k}() but the descriptor doesn't list that flow`);
  }
  const Config = Object.keys(d.config ?? {}).length ? schema(d.config) : undefined;
  const connector = {
    id: d.id,
    label: d.label,
    kind: d.kind,
    status: d.status,
    resumeMode: d.resumeMode,
    notes: d.notes,
    requiresLogin: Boolean(d.site.requiresLogin),
    terms: d.terms,
    enabledByDefault: d.enabledByDefault,
    loginUrl: d.site.login ?? d.site.home ?? null,
    loginCheckUrl: d.site.signedInCheck ?? null,
    hosts: d.site.hosts,
    steps: Object.keys(flows),
    descriptor: d,
    ...flows,
  };
  // the first contract called the send flow "reachout"
  if (flows.send) connector.reachout = flows.send;
  connector.plugin = Object.freeze({
    name: `connector:${d.id}`,
    inject: d.inject,
    Config,
    apply(ctx, config) {
      ctx.set(`connector:${d.id}`, connector);
      if (Object.keys(d.budgets ?? {}).length) ctx.effect(() => registerBoardBudgets(d.id, d.budgets), `budgets:${d.id}`);
      return adapter.setup?.(ctx, config);
    },
  });
  return Object.freeze(connector);
}
