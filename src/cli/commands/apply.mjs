// Apply runs and their gates: run, claim, confirm, kill switch, budgets, board preferences, backup.
import { existsSync } from 'node:fs';
import { loadConfig, configPath } from '../../config/index.mjs';
import { startRun, finishRun } from '../../db/index.mjs';
import { loadConnectors } from '../../connectors/registry.mjs';
import { loadMe } from '../../domain/profile/index.mjs';
import { boardPrefs, setBoardPref } from '../../domain/screening/prefs.mjs';
import { claim, confirm, pending, stop, go, backup, dailyBackup, startApplyRun, setSetting, runSummary } from '../../domain/applications/gates.mjs';
import { BUDGETS, CHANNELS, listBudgets, resolveBudget, setBudget, describeBudget } from '../../domain/budgets/index.mjs';
import { flags, payload, print, withDb, logRun } from '../helpers.mjs';

export default (argv) => ({
  // veyro config   the settings in force from veyro.config.yml (with defaults filled in); never holds secrets
  config() {
    print({ path: configPath(), exists: existsSync(configPath()), ...loadConfig() });
  },

  // veyro board get <board> | board set <board> min_lpa <n|''> | board set <board> apply_all <1|0>
  board() {
    const [action, board, key, value] = argv;
    if (action === 'get' && board) return print(withDb((db) => boardPrefs(db, loadMe(), board)));
    if (action === 'set' && board && key) {
      withDb((db) => setBoardPref(db, board, key, value ?? ''));
      return print(withDb((db) => boardPrefs(db, loadMe(), board)));
    }
    throw new Error("usage: veyro board get <board> | board set <board> min_lpa <n> | board set <board> apply_all <1|0>");
  },


  // veyro run start apply [--cap N] [--cap-<board> N] [--dry-run]   (other pipelines: veyro run start <pipeline> [connector])
  // veyro run brief <id> [board ...]   everything a session needs before it starts, in one read
  // veyro run finish <id> <ok|partial|failed> [json]   an apply run's totals come from the records; json adds notes
  async run() {
    const [action, a, b, c] = argv;
    if (action === 'brief') {
      const { runBrief } = await import('../../pipelines/brief.mjs');
      const boards = argv.slice(2);
      const all = await loadConnectors();
      return console.log(withDb((db) => runBrief(db, { runId: Number(a), connectors: (boards.length ? boards : [...all.keys()]).map((id) => all.get(id)).filter((x) => x?.steps.includes('apply')) })));
    }
    withDb((db) => {
      if (action === 'start' && a === 'apply') {
        const f = flags(argv.slice(2));
        const caps = {};
        if (f.cap) caps.default = Number(f.cap);
        for (const [k, v] of Object.entries(f)) if (k.startsWith('cap-')) caps[k.slice(4)] = Number(v);
        const saved = dailyBackup(db);
        print({ run: startApplyRun(db, { caps, dryRun: Boolean(f['dry-run']) }), dry_run: Boolean(f['dry-run']), backup: saved, pending: pending(db) });
      } else if (action === 'start') print({ run: startRun(db, a, b ?? null) });
      else if (action === 'finish') {
        const run = db.prepare('SELECT pipeline, status FROM runs WHERE id = ?').get(Number(a));
        if (!run) throw new Error(`no run ${a}`);
        // stopped, or its process died: a session still going in the background can't turn that into "ok"
        if (run.status !== 'running') throw new Error(`run ${a} is already closed (${run.status})`);
        const summary = { ...(run.pipeline === 'apply' ? runSummary(db, a) : {}), ...(c ? payload(c) : {}) };
        finishRun(db, Number(a), b, summary);
        print(summary);
      }
      else if (action === 'pid') db.prepare(`UPDATE runs SET pid = ? WHERE id = ? AND status = 'running'`).run(Number(b), Number(a)); // a windowed run's own process, for Stop
      else throw new Error('usage: veyro run start <pipeline> [...] | veyro run finish <id> <status> [json] | veyro run pid <id> <pid>');
    });
  },


  // veyro claim '<json>'  -> reserve one submit; exit 3 = refused, 4 = wait (pacing)
  claim() {
    const a = payload(argv[0]);
    const r = withDb((db) => {
      const out = claim(db, a);
      if (!out.ok && !out.retry_after_seconds) logRun(db, 'warn', `Not applying to ${a.role} at ${a.company}: ${out.reasons.join('; ')}`);
      return out;
    });
    print(r);
    if (!r.ok) process.exitCode = r.retry_after_seconds ? 4 : 3;
  },


  // veyro confirm <application id> '<json>'  -> what actually happened after the click
  confirm() {
    const o = payload(argv[1]);
    print(withDb((db) => {
      const out = confirm(db, argv[0], o);
      const app = db.prepare('SELECT company_name, role, connector FROM applications WHERE id = ?').get(out.id);
      const said = { Applied: 'Applied', DryRun: 'Dry run, not sent', Failed: 'Submit failed', NeedsInput: 'Needs an answer from you', NeedsConsent: 'Needs your consent tick', SKIP: 'Skipped', External: 'On the company site' }[out.status];
      logRun(db, out.status === 'Applied' ? 'done' : 'progress', `${said}: ${app.role} at ${app.company_name} (${app.connector})${o.notes && out.status !== 'Applied' ? `: ${o.notes}` : ''}`);
      return out;
    }));
  },


  // kill switch: veyro stop "<reason>" blocks every claim until veyro go
  stop() {
    withDb((db) => stop(db, argv.join(' ') || undefined));
    console.log('stopped: no claims will be granted until "veyro go"');
  },

  go() {
    withDb((db) => go(db));
    console.log('kill switch cleared');
  },


  // veyro budgets [--json]                                   every limit with its value and where it comes from
  // veyro budgets set <key> <value> [--board <id> | --channel email|linkedin_invite|linkedin_dm]
  //   value "off" = no limit, "" = back to veyro.config.yml / defaults.  Keys: veyro budgets keys
  async budgets() {
    const [action, key, value] = argv;
    const f = flags(argv);
    if (action === 'keys') return print(Object.fromEntries(Object.entries(BUDGETS).map(([k, d]) => [k, { scope: d.scope, default: d.default, label: d.label }])));
    if (action === 'set') {
      if (!key) throw new Error('usage: veyro budgets set <key> <value> [--board <id> | --channel <channel>]');
      const scope = f.board ?? f.channel ?? null;
      withDb((db) => setBudget(db, key, value === undefined || value?.startsWith?.('--') ? '' : value, scope));
      return console.log(withDb((db) => describeBudget(resolveBudget(db, key, BUDGETS[key].scope === 'board' && !scope ? '__all__' : scope))));
    }
    const boards = [...(await loadConnectors()).values()].filter((c) => c.steps.includes('apply')).map((c) => c.id);
    const rows = withDb((db) => listBudgets(db, { boards }));
    if (f.json) return print({ channels: CHANNELS, budgets: rows });
    for (const r of rows) console.log(`${r.key.padEnd(30)} ${String(r.scope).padEnd(16)} ${String(r.value ?? 'no limit').padEnd(12)} ${r.source}`);
  },


  // veyro set <key> <value>   raw setting; prefer "veyro budgets set" for limits
  set() {
    withDb((db) => setSetting(db, argv[0], argv[1]));
    console.log(`${argv[0]} = ${argv[1]}`);
  },


  backup() {
    console.log(withDb((db) => backup(db)));
  },
});
