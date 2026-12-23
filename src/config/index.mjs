// Per-install configuration: veyro.config.yml at the repo root (gitignored; copy
// veyro.config.example.yml). Set VEYRO_CONFIG to use another file. Everything has a system
// default, so the file is optional. Secrets never go here: Gmail credentials live in .env.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { schema } from '../kernel/schema.mjs';
import { REPO_ROOT } from './paths.mjs';

export const ConfigSchema = schema({
  timezone: { type: 'string' }, // IANA name, e.g. Asia/Kolkata; default: this machine's zone
  connectors: { type: 'object', default: {} }, // <id>: { enabled?: false, ...connector config }
  budgets: {
    type: 'object',
    default: {},
    fields: {
      global: { type: 'object', default: {} }, // <budget key>: value
      boards: { type: 'object', default: {} }, // <board id>: { <budget key>: value }
      channels: { type: 'object', default: {} }, // email | linkedin_invite | linkedin_dm: { <budget key>: value }
    },
  },
  resumes: {
    type: 'object',
    default: {},
    fields: {
      'ai-tiebreak': { type: 'boolean', default: false }, // ask a lean model when two resumes score close
      'tiebreak-margin': { type: 'number', min: 0, max: 1, default: 0.1 },
    },
  },
  runs: {
    type: 'object',
    default: {},
    fields: {
      // boards ticked by default when starting Scan & Apply in the UI
      'default-boards': { type: 'array', of: 'string', default: ['instahyre', 'wellfound', 'yc'] },
      // headless: Claude Code runs in the background and reports to the Runs page, approvals in the Inbox.
      // terminal: the older way, a visible Claude Code window you approve in.
      launcher: { type: 'enum', values: ['headless', 'terminal'], default: 'headless' },
      // false: a run loads only what VEYRO needs, which costs less on every turn. true: also your own
      // Claude Code plugins, MCP servers, hooks and settings (needed if your sign-in lives in those settings)
      'inherit-setup': { type: 'boolean', default: false },
      // how long a run waits for your yes in the Inbox before it takes it as a no
      'approval-timeout-minutes': { type: 'integer', min: 1, max: 240, default: 15 },
      // a ceiling on one run's Claude Code turns, and (optional) its estimated spend
      'max-turns': { type: 'integer', min: 5, max: 2000, default: 300 },
      'max-budget-usd': { type: 'number', min: 0.1, default: null },
    },
  },
  agent: {
    type: 'object',
    default: {},
    fields: {
      model: { type: 'string', default: 'sonnet' }, // sonnet | opus | haiku | a full model id
      effort: { type: 'enum', values: ['low', 'medium', 'high'], default: 'medium' },
    },
  },
});

export const configPath = () => process.env.VEYRO_CONFIG || join(REPO_ROOT, 'veyro.config.yml');

let cached = null;

/** The validated config with defaults filled in. Cached per process; pass fresh: true to re-read. */
export function loadConfig({ fresh = false, path = configPath() } = {}) {
  if (cached && !fresh && cached.path === path) return cached.value;
  let raw = {};
  if (existsSync(path)) {
    raw = loadYaml(readFileSync(path, 'utf8')) ?? {};
    if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${path}: expected a mapping at the top level`);
  }
  let value;
  try {
    value = ConfigSchema.validate(raw);
  } catch (err) {
    throw new Error(`${path}: ${err.message}`);
  }
  cached = { path, value };
  return value;
}

/**
 * A connector's own config block, and whether it is on. First match wins:
 *   the on/off switch in the UI (settings connector:<id>, passed as toggles)
 *   connectors.<id>.enabled in veyro.config.yml
 *   the connector's own default (off when its terms forbid automated use)
 */
export function connectorConfig(id, config = loadConfig(), { enabledByDefault = true, toggles = {} } = {}) {
  const own = config.connectors?.[id] ?? {};
  const { enabled, ...rest } = own;
  if (toggles[id] === 'on' || toggles[id] === 'off') return { enabled: toggles[id] === 'on', config: rest, source: 'switch' };
  if (enabled !== undefined) return { enabled: enabled !== false, config: rest, source: 'config' };
  return { enabled: enabledByDefault, config: rest, source: 'default' };
}
