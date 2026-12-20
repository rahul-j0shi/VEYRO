// Budgets: every limit the gates enforce, in one place, with system defaults.
//
// A budget has a key ("applications.per-day") and a scope:
//   global   one value for everything
//   board    per job board / connector ("naukri"), falling back to the global value
//   channel  per outreach channel ("email", "linkedin_invite", "linkedin_dm")
//
// Where a value comes from, first match wins:
//   1. a setting saved from the UI or CLI    budget:<key>:<scope>   (or the legacy key, e.g. cap_per_day:naukri)
//   2. veyro.config.yml                      budgets.boards.<id> / budgets.channels.<id>
//   3. the connector's own default           (a board limit, e.g. YC allows 5 applications a week)
//   4. the global setting / config / system default
// A value of "off" means no limit and stops the lookup there.
import { createHash } from 'node:crypto';
import { getSetting, setSetting, deleteSetting } from '../../db/settings.mjs';
import { loadConfig } from '../../config/index.mjs';

export const CHANNELS = Object.freeze(['email', 'linkedin_invite', 'linkedin_dm']);

export const BUDGETS = Object.freeze({
  'applications.per-run': { scope: 'board', default: 10, label: 'Applications per board in one run' },
  'applications.per-day': { scope: 'board', default: 30, legacy: 'cap_per_day', label: 'Applications per board in 24 hours' },
  'applications.per-week': { scope: 'board', default: null, legacy: 'cap_per_week', label: 'Applications per board in 7 days' },
  'applications.min-gap-seconds': { scope: 'board', default: 15, legacy: 'min_gap_seconds', label: 'Seconds between two submits on a board' },
  'applications.total-per-day': { scope: 'global', default: 60, label: 'Applications across all boards in 24 hours' },
  'drafts.per-day': { scope: 'global', default: 50, label: 'New outreach drafts in 24 hours' },
  'outreach.per-day': { scope: 'channel', default: { email: 20, linkedin_invite: 15, linkedin_dm: 15 }, legacy: 'cap_per_day', label: 'Messages per channel in 24 hours' },
  'outreach.per-hour': { scope: 'channel', default: { email: 8 }, label: 'Messages per channel in one hour' },
  'outreach.min-gap-seconds': { scope: 'channel', default: { email: 45, linkedin_invite: 20, linkedin_dm: 20 }, legacy: 'min_gap_seconds', label: 'Seconds between two messages' },
  'outreach.jitter-seconds': { scope: 'channel', default: { email: 30, linkedin_invite: 10, linkedin_dm: 10 }, label: 'Random extra seconds added to the gap' },
  'outreach.quiet-hours': { scope: 'channel', default: {}, type: 'window', label: 'Local hours with no sending (e.g. 22:00-08:00)' },
  'followup.after-days': { scope: 'global', default: 7, label: 'Days before one follow-up is drafted' },
  'fetch.per-run': { scope: 'board', default: 20, label: 'New jobs per board that one fetch sends on to triage and the queue, best and freshest first' },
  'fetch.pages-per-run': { scope: 'board', default: 5, label: 'Pages or API calls one fetch reads per board' },
  'research.per-day': { scope: 'global', default: 30, label: 'Companies researched in 24 hours' },
  'research.browser-per-day': { scope: 'global', default: 10, label: 'Company or people lookups in your browser (LinkedIn) in 24 hours' },
  'research.ttl-days': { scope: 'global', default: 30, label: 'Days before a company is researched again' },
});

// Limits a board puts on the account itself. Connectors add theirs at load time
// (registerBoardBudgets); this seed keeps them in force when no kernel is running.
const boardDefaults = new Map([
  ['yc', { 'applications.per-week': 5 }],
  // boards whose terms ban automation: a human pace when the user turns them on
  ['linkedin', { 'applications.per-day': 10, 'applications.min-gap-seconds': 60 }],
  ['naukri', { 'applications.per-day': 10, 'applications.min-gap-seconds': 60 }],
]);

/** A connector's own budget defaults. Returns a disposer (a kernel effect). */
export function registerBoardBudgets(board, values) {
  for (const k of Object.keys(values)) if (!BUDGETS[k] || BUDGETS[k].scope !== 'board') throw new Error(`${board}: "${k}" is not a board budget`);
  const prev = boardDefaults.get(board);
  boardDefaults.set(board, { ...(prev ?? {}), ...values });
  return () => (prev ? boardDefaults.set(board, prev) : boardDefaults.delete(board));
}

const WINDOW = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;
const OFF = new Set(['off', 'none', 'no limit', 'unlimited']);

/** Parse a stored or configured value. undefined = not set here, keep looking. */
function parse(def, raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (OFF.has(String(raw).trim().toLowerCase())) return { value: null };
  if (def.type === 'window') {
    if (!WINDOW.test(String(raw).trim())) throw new Error(`"${raw}" is not a window like 22:00-08:00`);
    return { value: String(raw).trim() };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`"${raw}" is not a number of 0 or more`);
  return { value: n };
}

export function budgetDef(key) {
  const def = BUDGETS[key];
  if (!def) throw new Error(`unknown budget "${key}" (known: ${Object.keys(BUDGETS).join(', ')})`);
  return def;
}

/** @returns {{ key, scope, value: number|string|null, source: string }} value null = no limit */
export function resolveBudget(db, key, scope = null, { config = loadConfig() } = {}) {
  const def = budgetDef(key);
  if (def.scope !== 'global' && !scope) throw new Error(`budget ${key} needs a ${def.scope}`);
  const b = config.budgets ?? {};
  const steps = [];
  if (def.scope !== 'global') {
    steps.push(['setting', () => getSetting(db, `budget:${key}:${scope}`)]);
    if (def.legacy) steps.push(['setting', () => getSetting(db, `${def.legacy}:${scope}`)]);
    const block = def.scope === 'board' ? b.boards?.[scope] : b.channels?.[scope];
    steps.push(['config', () => block?.[key]]);
    if (def.scope === 'board') steps.push(['connector default', () => boardDefaults.get(scope)?.[key]]);
    else steps.push(['system default', () => (def.default?.[scope] === undefined ? undefined : def.default[scope] ?? 'off')]);
  }
  if (def.scope !== 'channel') {
    steps.push(['setting', () => getSetting(db, `budget:${key}`)]);
    if (def.legacy && def.scope === 'board') steps.push(['setting', () => getSetting(db, def.legacy)]);
    steps.push(['config', () => b.global?.[key]]);
    steps.push(['system default', () => def.default ?? 'off']);
  }
  for (const [source, read] of steps) {
    const hit = parse(def, read());
    if (hit) return { key, scope: def.scope === 'global' ? null : scope, value: hit.value, source };
  }
  return { key, scope, value: null, source: 'no limit' };
}

/** Save a budget from the UI or CLI. An empty value removes the setting (back to config/defaults). */
export function setBudget(db, key, value, scope = null) {
  const def = budgetDef(key);
  if (def.scope === 'channel' && !scope) throw new Error(`budget ${key} needs a channel`);
  if (def.scope === 'global') scope = null;
  if (def.scope === 'channel' && !CHANNELS.includes(scope)) throw new Error(`unknown channel "${scope}" (${CHANNELS.join(', ')})`);
  if (def.scope === 'board' && scope && !/^[a-z][a-z0-9-]*$/.test(scope)) throw new Error(`unknown board "${scope}"`);
  const name = scope ? `budget:${key}:${scope}` : `budget:${key}`; // a board budget with no board applies to all boards
  // The legacy key would otherwise resurface once this one is cleared.
  if (def.legacy) deleteSetting(db, scope ? `${def.legacy}:${scope}` : def.legacy);
  if (value === '' || value === null || value === undefined) return deleteSetting(db, name);
  parse(def, value); // throws on a bad value
  setSetting(db, name, String(value).trim());
}

/** Every budget with its effective value, for `veyro budgets` and the Settings page. */
export function listBudgets(db, { boards = [], config = loadConfig() } = {}) {
  const rows = [];
  for (const [key, def] of Object.entries(BUDGETS)) {
    const scopes = def.scope === 'global' ? [null] : def.scope === 'channel' ? CHANNELS : [null, ...boards];
    for (const scope of scopes) {
      if (def.scope === 'board' && scope === null) {
        // the value boards fall back to
        const g = resolveBudget(db, key, '__all__', { config });
        rows.push({ key, scope: 'all boards', label: def.label, value: g.value, source: g.source });
        continue;
      }
      const r = resolveBudget(db, key, scope, { config });
      rows.push({ key, scope: scope ?? 'global', label: def.label, value: r.value, source: r.source });
    }
  }
  return rows;
}

// ---- helpers the gates use ----

/** Minutes since midnight of `at` in `timeZone`. */
function localMinutes(at, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at));
  const h = Number(parts.find((p) => p.type === 'hour').value);
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}

/** Is `at` inside a "HH:MM-HH:MM" window (it may cross midnight)? Returns seconds until it ends. */
export function quietWindow(window, at = Date.now(), timeZone = undefined) {
  if (!window) return { quiet: false, endsInSeconds: 0 };
  const [, h1, m1, h2, m2] = window.match(WINDOW);
  const start = Number(h1) * 60 + Number(m1);
  const end = Number(h2) * 60 + Number(m2);
  const t = localMinutes(at, timeZone);
  const quiet = start <= end ? t >= start && t < end : t >= start || t < end;
  if (!quiet) return { quiet: false, endsInSeconds: 0 };
  const minutesLeft = (end - t + 1440) % 1440 || 1440;
  return { quiet: true, endsInSeconds: minutesLeft * 60 };
}

/** A stable random-looking extra wait in [0, max] seconds for one message (same answer on every claim). */
export function jitterSeconds(max, seed) {
  if (!max) return 0;
  const n = parseInt(createHash('sha256').update(String(seed)).digest('hex').slice(0, 8), 16);
  return n % (Math.floor(max) + 1);
}

export function describeBudget(r) {
  const scope = r.scope === '__all__' ? 'all boards' : r.scope;
  return `${r.key}${scope ? ` for ${scope}` : ''} = ${r.value ?? 'no limit'} (${r.source})`;
}
