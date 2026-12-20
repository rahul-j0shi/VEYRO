// A small config schema: enough to validate plugin and user config with clear messages.
//
//   const Config = schema({
//     min_lpa: { type: 'number', min: 0, default: 0 },
//     mode: { type: 'enum', values: ['send', 'draft'], default: 'draft' },
//     boards: { type: 'array', of: 'string', default: [] },
//   });
//   Config.validate({ min_lpa: 12 })  // -> { min_lpa: 12, mode: 'draft', boards: [] }
//
// Unknown keys are kept as they are, so a newer config never breaks an older plugin.

export class SchemaError extends Error {
  constructor(problems) {
    super(problems.join('; '));
    this.name = 'SchemaError';
    this.problems = problems;
  }
}

const TYPES = new Set(['string', 'number', 'integer', 'boolean', 'enum', 'array', 'object', 'any']);

function checkValue(field, value, path, problems) {
  if (value === undefined || value === null) {
    if (field.required) problems.push(`${path} is required`);
    return value;
  }
  switch (field.type) {
    case 'string':
      if (typeof value !== 'string') problems.push(`${path} must be text`);
      else if (field.pattern && !new RegExp(field.pattern).test(value)) problems.push(`${path} must match ${field.pattern}`);
      return value;
    case 'number':
    case 'integer': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) problems.push(`${path} must be a number`);
      else if (field.type === 'integer' && !Number.isInteger(n)) problems.push(`${path} must be a whole number`);
      else if (field.min !== undefined && n < field.min) problems.push(`${path} must be at least ${field.min}`);
      else if (field.max !== undefined && n > field.max) problems.push(`${path} must be at most ${field.max}`);
      return n;
    }
    case 'boolean':
      if (typeof value === 'boolean') return value;
      if (['true', 'yes', 'on', '1'].includes(String(value).toLowerCase())) return true;
      if (['false', 'no', 'off', '0'].includes(String(value).toLowerCase())) return false;
      problems.push(`${path} must be true or false`);
      return value;
    case 'enum':
      if (!field.values.includes(value)) problems.push(`${path} must be one of ${field.values.join(', ')}`);
      return value;
    case 'array':
      if (!Array.isArray(value)) {
        problems.push(`${path} must be a list`);
        return value;
      }
      return field.of ? value.map((v, i) => checkValue(typeof field.of === 'string' ? { type: field.of } : field.of, v, `${path}[${i}]`, problems)) : value;
    case 'object':
      if (typeof value !== 'object' || Array.isArray(value)) {
        problems.push(`${path} must be a mapping`);
        return value;
      }
      return field.fields ? fill(field.fields, value, `${path}.`, problems) : value;
    default:
      return value;
  }
}

function fill(fields, input, prefix, problems) {
  const out = { ...(input ?? {}) };
  for (const [key, field] of Object.entries(fields)) {
    let v = out[key];
    if ((v === undefined || v === null) && field.default !== undefined) {
      v = typeof field.default === 'object' && field.default !== null ? structuredClone(field.default) : field.default;
    }
    v = checkValue(field, v, `${prefix}${key}`, problems);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

export function schema(fields) {
  for (const [key, f] of Object.entries(fields)) {
    if (!TYPES.has(f.type)) throw new Error(`schema field "${key}": unknown type "${f.type}"`);
    if (f.type === 'enum' && !Array.isArray(f.values)) throw new Error(`schema field "${key}": enum needs values`);
  }
  return Object.freeze({
    fields,
    validate(input = {}) {
      const problems = [];
      const out = fill(fields, input, '', problems);
      if (problems.length) throw new SchemaError(problems);
      return out;
    },
  });
}
