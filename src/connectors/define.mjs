// The adapter contract. Every source VEYRO talks to is a connector: a module
// whose default export is `defineConnector({...})`. Pipelines only see this shape.
//
// A connector implements one or more steps. Each step is either
//   - a function (ctx) => ...            run by Node itself (HTTP/API, local scripts), or
//   - agent({ playbook, actor })         run by Claude following a playbook file:
//       actor 'claude-in-chrome'  Rahul's real Chrome with his signed-in sessions (job boards, LinkedIn)
//       actor 'playwright'        a browser Claude drives through the Playwright MCP; no session,
//                                 but file upload works (company ATS forms)
//
// Steps and the pipeline they serve:
//   research  -> companies / people          (research pipeline)
//   find      -> listings                    (find pipeline)
//   apply     -> applications                (apply pipeline)
//   reachout  -> outreach (emails, notes, DMs) (reachout pipeline)
//
// resumeMode: how a resume reaches the employer
//   'profile'          the board uses the resume already on Rahul's profile (see board_resume_sync)
//   'per-application'  each application uploads a file; the variant picker chooses which
//   'attachment'       attached to an email by a reach-out channel
//   'none'             never sends a resume

export const STEPS = ['research', 'find', 'apply', 'reachout'];
export const AGENT_ACTORS = ['claude-in-chrome', 'playwright'];
export const RESUME_MODES = ['profile', 'per-application', 'attachment', 'none'];

const AGENT = Symbol('agent-step');

export function agent({ playbook, actor = 'claude-in-chrome' }) {
  if (!playbook) throw new Error('agent step needs a playbook path');
  if (!AGENT_ACTORS.includes(actor)) throw new Error(`unknown agent actor "${actor}"`);
  return Object.freeze({ [AGENT]: true, kind: 'agent', playbook, actor });
}

export const isAgentStep = (s) => Boolean(s && s[AGENT]);

export function defineConnector(spec) {
  const { id, label, resumeMode = 'none' } = spec;
  if (!id || !/^[a-z0-9-]+$/.test(id)) throw new Error(`connector id "${id}" must be kebab-case`);
  if (!label) throw new Error(`connector ${id}: missing label`);
  if (!RESUME_MODES.includes(resumeMode)) throw new Error(`connector ${id}: unknown resumeMode "${resumeMode}"`);
  const steps = STEPS.filter((s) => spec[s] !== undefined);
  if (!steps.length) throw new Error(`connector ${id}: implements no step (${STEPS.join(', ')})`);
  for (const s of steps) {
    const v = spec[s];
    if (typeof v !== 'function' && !isAgentStep(v)) {
      throw new Error(`connector ${id}: step "${s}" must be a function or agent({...})`);
    }
  }
  return Object.freeze({
    requiresLogin: false,
    loginUrl: null,
    loginCheckUrl: null,
    caps: {},
    notes: '',
    ...spec,
    resumeMode,
    steps,
  });
}

/**
 * @typedef {object} Listing  what a find step produces; mirrors the listings table
 * @property {string} connector
 * @property {string} url
 * @property {string} [external_id]
 * @property {string} [apply_url]
 * @property {string} [company_name]
 * @property {string} [title]
 * @property {string} [location]
 * @property {'india'|'remote'|'abroad'} [region]
 * @property {string} [salary_text]
 * @property {number} [min_years]
 * @property {'in_platform'|'external'|'email'|'dm'|'unknown'} [apply_method]
 * @property {string} [posted_at]
 * @property {string} [jd_text]
 */
