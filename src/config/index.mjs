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
      'default-boards': { type: 'array', of: 'string', default: ['naukri', 'linkedin', 'instahyre', 'wellfound', 'yc'] },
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

/** A connector's own config block, and whether it is enabled (default: yes). */
export function connectorConfig(id, config = loadConfig()) {
  const own = config.connectors?.[id] ?? {};
  const { enabled = true, ...rest } = own;
  return { enabled: enabled !== false, config: rest };
}
