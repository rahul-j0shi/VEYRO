// Writes answers the user gives back into their profile, so nothing is asked twice.
// Line edits, not a YAML re-dump: comments and layout in me.yml survive.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { profilePath } from './index.mjs';

const indentOf = (line) => line.match(/^ */)[0].length;
const isContent = (line) => line.trim() !== '' && !line.trim().startsWith('#');

// Numbers and true/false/null stay bare so YAML keeps their type ("false" as a string is truthy).
function scalar(value) {
  const s = String(value).trim();
  if (/^-?\d+(\.\d+)?$/.test(s) || /^(true|false|null)$/.test(s)) return s;
  return JSON.stringify(s);
}

// Values the code calculates with. A typo here would quietly fall back to a default (a band of "abc"
// became 2-3 years), so it is refused instead.
const NUMERIC = /^(targets\.experience_band\.(min|max)|compensation\.(minimum_lpa|current_ctc_lpa)|notice\.contractual_days)$/;
const YES_NO = { yes: 'true', no: 'false', true: 'true', false: 'false' };

function checked(dotted, value, current) {
  const s = String(value).trim();
  if (NUMERIC.test(dotted) && !/^\d+(\.\d+)?$/.test(s)) throw new Error(`${dotted} needs a number, not "${s}"`);
  if (typeof current !== 'boolean') return s;
  const b = YES_NO[s.toLowerCase()];
  if (!b) throw new Error(`${dotted} needs true or false, not "${s}"`);
  return b;
}

/** Replace the value at a dotted path (e.g. "identity.date_of_birth") in me.yml. */
export function setMeValue(dotted, value, file = profilePath('me.yml')) {
  const keys = dotted.split('.');
  const original = readFileSync(file, 'utf8');
  const lines = original.split('\n');
  let start = 0;
  let end = lines.length;
  let hit = -1;
  for (let depth = 0; depth < keys.length; depth++) {
    const re = new RegExp(`^ {${depth * 2}}${keys[depth].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\s|$)`);
    hit = -1;
    for (let i = start; i < end; i++) {
      if (re.test(lines[i])) { hit = i; break; }
    }
    if (hit < 0) throw new Error(`me.yml has no "${keys.slice(0, depth + 1).join('.')}"`);
    start = hit + 1;
    end = lines.length;
    for (let i = start; i < lines.length; i++) {
      if (isContent(lines[i]) && indentOf(lines[i]) <= depth * 2) { end = i; break; }
    }
  }
  value = checked(dotted, value, keys.reduce((o, k) => o?.[k], loadYaml(original)));
  const m = lines[hit].match(/^(\s*[^:]+:)\s*([^#]*?)(\s+#.*)?$/);
  lines[hit] = `${m[1]} ${scalar(value)}${m[3] ?? ''}`;
  const next = lines.join('\n');
  const parsed = loadYaml(next); // throws on a broken edit; the file is untouched
  let v = parsed;
  for (const k of keys) v = v?.[k];
  if (String(v) !== String(value).trim()) throw new Error(`write check failed for ${dotted}`);
  // (String(false) === 'false', so booleans pass this check with their type intact)
  writeFileSync(file, next);
  return { path: dotted, value: v };
}

const BANK_HEADER = `\n## Added by VEYRO\n\nAnswers you gave when a form asked something the bank didn't cover.\n\n| Question | Answer |\n|---|---|\n`;

/** Append a question/answer row to the answer bank's "Added by VEYRO" table. */
export function appendAnswerBank(question, answer, file = profilePath('answer-bank.md')) {
  const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
  let text = existsSync(file) ? readFileSync(file, 'utf8') : '# Answer bank\n';
  if (!text.includes('## Added by VEYRO')) text = text.replace(/\s*$/, '\n') + BANK_HEADER;
  text = text.replace(/\s*$/, '\n') + `| ${cell(question)} | ${cell(answer)} |\n`;
  writeFileSync(file, text);
}
