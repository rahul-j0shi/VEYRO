// Run the code steps of a pipeline across connectors. Agent steps are listed,
// not run: those belong to a skill session (Claude in Chrome / Playwright).
import { startRun, finishRun } from '../db/index.mjs';
import { connectorsFor, getConnector, urlRouter } from '../connectors/registry.mjs';
import { isAgentStep } from '../connectors/define.mjs';
import { screenNew, screenBand } from '../domain/screening/screen.mjs';
import { bandOf } from '../domain/screening/band.mjs';
import { loadMe } from '../domain/profile/index.mjs';
import { floorFor, globalFloorLpa } from '../domain/screening/prefs.mjs';
import { targetingFrom } from '../domain/targeting/index.mjs';

export async function runStep(db, step, { connector, offline = false, args = [], log = console.error } = {}) {
  const targets = connector ? [await getConnector(connector)] : await connectorsFor(step);
  const results = {};
  const agentOnly = [];
  const route = await urlRouter();
  for (const c of targets) {
    const impl = c[step];
    if (!impl) throw new Error(`${c.id} has no ${step} step`);
    if (isAgentStep(impl)) {
      agentOnly.push(c.id);
      continue;
    }
    const runId = startRun(db, step === 'find' ? 'find' : step, c.id);
    log(`${step}: ${c.id}`);
    try {
      results[c.id] = await impl({ db, runId, offline, args, route });
      finishRun(db, runId, 'ok', results[c.id]);
    } catch (err) {
      finishRun(db, runId, 'failed', { error: String(err.message ?? err) });
      results[c.id] = { error: String(err.message ?? err) };
    }
  }
  return { results, agentOnly };
}

export async function find(db, opts = {}) {
  const out = await runStep(db, 'find', opts);
  const me = loadMe();
  const band = bandOf(me);
  out.screened = screenNew(db, { minimumInr: globalFloorLpa(me) * 100_000, band, floorFor: floorFor(db, me), targeting: targetingFrom(me) });
  out.band = { [`${band.min}-${band.max} yrs`]: 1, ...screenBand(db, band) };
  if (opts.triage !== false) {
    const { triage } = await import('./triage.mjs');
    out.triage = await triage(db, { limit: opts.triageLimit ?? 50, connector: opts.connector ?? null, log: opts.log });
  }
  return out;
}

export const research = (db, opts = {}) => runStep(db, 'research', opts);
