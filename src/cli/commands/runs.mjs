// Runs, prompts and diagnostics: ask/answer, run log, agent runs, sign-ins, doctor, connectors.
import { ask, answerPrompt, getPrompt, expirePrompt, logEvent, events, waitingPrompts, answerQuestion } from '../../domain/inbox/index.mjs';
import { doctor as doctorChecks } from '../../libs/platform-doctor/index.mjs';
import { logins, setLogin } from '../../libs/platform-signin/index.mjs';
import { startUiRun, stopUiRun, pauseUiRun, resumeUiRun, reapDeadRuns } from '../../pipelines/agent.mjs';
import { loadConnectors, connectorStates, boot } from '../../connectors/registry.mjs';
import { setSetting, deleteSetting } from '../../db/settings.mjs';
import { isAgentStep } from '../../connectors/define.mjs';
import { readFileSync } from 'node:fs';
import { flags, payload, print, withDb, logRun } from '../helpers.mjs';
import { listFlows, readFlow, writeFlow, resetFlow } from '../../domain/flows/index.mjs';
import { savePreset, listPresets, deletePreset, runPreset } from '../../domain/presets/index.mjs';

export default (argv) => ({
  // veyro connectors [--json] [--all]   active connectors; --all adds inactive and turned-off ones with the reason
  // veyro connectors [--all] [--json] | on|off|default <id>
  async connectors() {
    const [action, id] = argv;
    if (['on', 'off', 'default'].includes(action)) {
      const { all } = await boot();
      if (!all.has(id)) throw new Error(`unknown connector "${id}"`);
      return withDb((db) => {
        if (action === 'default') deleteSetting(db, `connector:${id}`);
        else setSetting(db, `connector:${id}`, action);
        const c = all.get(id);
        print({ id, switch: action, terms: c.descriptor.terms.automation, note: action === 'on' && c.descriptor.terms.automation === 'forbidden' ? `${c.label}'s terms forbid automated use: ${c.descriptor.terms.note}` : undefined });
      });
    }
    const f = flags(argv);
    const states = (await connectorStates()).filter((s) => f.all || s.state === 'active');
    if (f.json) {
      return print(states.map(({ connector: c, state, reason, source }) => ({
        id: c.id, label: c.label, kind: c.kind, status: c.status, state, reason, source,
        terms: c.descriptor.terms, enabledByDefault: c.descriptor.enabledByDefault,
        resumeMode: c.resumeMode, requiresLogin: c.requiresLogin, loginUrl: c.loginUrl, loginCheckUrl: c.loginCheckUrl,
        steps: Object.fromEntries(c.steps.map((s) => [s, isAgentStep(c[s]) ? c[s].actor : 'code'])),
        playbooks: Object.fromEntries(c.steps.filter((s) => isAgentStep(c[s])).map((s) => [s, c[s].playbook])),
      })));
    }
    for (const { connector: c, state, reason } of states) {
      const steps = c.steps.map((s) => (isAgentStep(c[s]) ? `${s}:${c[s].actor}` : `${s}:code`)).join('  ');
      console.log(`${c.id.padEnd(12)} ${c.kind.padEnd(9)} ${c.status.padEnd(6)} resume=${c.resumeMode.padEnd(15)} ${steps}${state === 'active' ? '' : `   [${state}: ${reason}]`}`);
    }
  },

  // Saved run settings. veyro presets | save <name> <pipeline> '<json params>' | run <name> | delete <name>
  presets() {
    const [a, name, pipeline, json] = argv;
    withDb((db) => {
      if (a === 'save') print(savePreset(db, { name, pipeline, params: json ? payload(json) : {} }));
      else if (a === 'run') print(runPreset(db, name, startUiRun));
      else if (a === 'delete') print(deletePreset(db, name));
      else print(listPresets(db));
    });
  },

  // Per-board playbooks, and your own versions of them (profile/flows/<id>/).
  // veyro flows [<connector>] | show <connector> <flow> | set <connector> <flow> < file | reset <connector> <flow>   [--json]
  async flows() {
    const [a, b, c] = argv;
    const all = await loadConnectors();
    const get = (id) => {
      const x = all.get(id);
      if (!x) throw new Error(`unknown connector "${id}"`);
      return x;
    };
    if (a === 'show') return print(readFlow(get(b), c));
    if (a === 'set') return print(writeFlow(get(b), c, readFileSync(0, 'utf8')));
    if (a === 'reset') return print(resetFlow(get(b), c));
    const list = (a ? [get(a)] : [...all.values()]).map((x) => ({ connector: x.id, flows: listFlows(x) })).filter((x) => x.flows.length);
    if (flags(argv).json) return print(list);
    for (const x of list) for (const f of x.flows) console.log(`${x.connector.padEnd(12)} ${f.flow.padEnd(8)} ${f.source.padEnd(8)} ${f.path}`);
  },

  // Inside a UI-started run (VEYRO_RUN set): pause until the user answers in the UI.
  // veyro ask '{"kind": "question"|"action", "text", "connector", "url", "save_to": "bank"|"me:<path>"}' [--wait 600]
  // exit 0 = answered/done (answer printed), 3 = skipped or no answer in time
  async ask() {
    const f = flags(argv.slice(1));
    const wait = Number(f.wait ?? 600);
    const run = process.env.VEYRO_RUN ? Number(process.env.VEYRO_RUN) : null;
    const id = withDb((db) => ask(db, { ...payload(argv[0]), run }));
    const deadline = Date.now() + wait * 1000;
    for (;;) {
      const p = withDb((db) => getPrompt(db, id));
      if (p.status !== 'waiting') {
        print({ prompt: id, status: p.status, answer: p.answer });
        if (!['answered', 'done'].includes(p.status)) process.exitCode = 3;
        return;
      }
      if (Date.now() > deadline) {
        withDb((db) => expirePrompt(db, id));
        print({ prompt: id, status: 'expired', answer: null });
        process.exitCode = 3;
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  },


  // veyro answer <prompt id> '{"answer": "..."}' | '{"status": "done"|"skipped"}'
  answer() {
    print(withDb((db) => answerPrompt(db, argv[0], payload(argv[1]))));
  },


  // progress line for the UI's live log: veyro log "Naukri: applied 3/10" [--level progress|info|warn|error]
  log() {
    const f = flags(argv);
    const text = f._.join(' ');
    if (!text) throw new Error('usage: veyro log "<text>" [--level progress]');
    withDb((db) => logEvent(db, process.env.VEYRO_RUN ?? f.run, f.level ?? 'progress', text));
  },


  // veyro events <run id> [--after <event id>]   the live log
  events() {
    const f = flags(argv.slice(1));
    print(withDb((db) => events(db, argv[0], f.after ?? 0)));
  },


  // veyro prompts   prompts waiting on the user
  prompts() {
    print(withDb((db) => waitingPrompts(db)));
  },


  // veyro questions answer <id> "<answer>"   answer an open question; it joins the answer bank
  questions() {
    const [action, id, ...rest] = argv;
    if (action !== 'answer') throw new Error('usage: veyro questions answer <id> "<answer>"');
    print(withDb((db) => answerQuestion(db, id, rest.join(' '))));
  },


  // veyro doctor [--chrome] [--force] [--strict]   pre-flight checks
  //   --chrome probes the extension (~$0.03, cached 10 min); --strict exits 3 when a check fails
  doctor() {
    const f = flags(argv);
    const r = withDb((db) => doctorChecks(db, { chrome: Boolean(f.chrome), forceChrome: Boolean(f.force) }));
    print(r);
    if (!r.ok && f.strict) process.exitCode = 3;
  },


  // veyro login status                      sign-in checklist for every board that needs one
  // veyro login set <board> in|out ["why"]   record it; several at once: login set naukri=in "shine=out:why" (Scan & Apply calls this when it lands on a login page)
  // veyro login check [board ...]            starts a short run (Haiku) that checks each board's signed-in page
  async login() {
    const [action, ...rest] = argv;
    const boards = [...(await loadConnectors()).values()].filter((c) => c.requiresLogin);
    if (action === 'set') {
      // one board with a reason, or several at once: naukri=in "shine=out:redirected to login"
      const each = rest.map((x) => /^([a-z0-9-]+)=(in|out)(?::(.*))?$/s.exec(x));
      const many = each.length > 0 && each.every(Boolean);
      const changes = many ? each.map((m) => m.slice(1)) : [[rest[0], rest[1], rest.slice(2).join(' ')]];
      const known = (id) => boards.find((c) => c.id === id);
      for (const [board] of changes) if (!known(board)) throw new Error(`unknown board "${board}" (one of ${boards.map((c) => c.id).join(', ')})`);
      const saved = withDb((db) => Object.fromEntries(changes.map(([board, state, why]) => {
        logRun(db, state === 'in' ? 'progress' : 'warn', `${known(board).label}: signed ${state}${why ? ` (${why})` : ''}`);
        return [board, setLogin(db, board, state, { detail: why, by: process.env.VEYRO_RUN ? `run ${process.env.VEYRO_RUN}` : 'user' })];
      })));
      return print(many ? saved : saved[rest[0]]);
    }
    if (action === 'check') {
      return print(withDb((db) => startUiRun(db, 'logins', { boards: rest })));
    }
    if (action && action !== 'status') throw new Error('usage: veyro login status | set <board> in|out ["why"] | set <board>=in ... | check [board ...]');
    const states = withDb((db) => logins(db, boards.map((c) => c.id)));
    print(boards.map((c) => ({ id: c.id, label: c.label, loginUrl: c.loginUrl, ...states[c.id] })));
  },


  // veyro agent start <find|research|apply|reachout> '<json params>' | stop|pause|resume <run id> | reap
  agent() {
    const [action, a, b] = argv;
    withDb((db) => {
      if (action === 'start') print(startUiRun(db, a, b ? payload(b) : {}));
      else if (action === 'stop') print(stopUiRun(db, a));
      else if (action === 'pause') print(pauseUiRun(db, a));
      else if (action === 'resume') print(resumeUiRun(db, a));
      else if (action === 'reap') print({ closed: reapDeadRuns(db) });
      else throw new Error('usage: veyro agent start <pipeline> <json> | stop|pause|resume <run id> | reap');
    });
  },
});
