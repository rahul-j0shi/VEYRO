// Run the code steps of a pipeline across connectors. Agent steps are listed,
// not run: those belong to a skill session (Claude in Chrome / Playwright).
import { startRun, finishRun, tx } from '../db/index.mjs';
import { boot, connectorsFor, getConnector, urlRouter } from '../connectors/registry.mjs';
import { isAgentStep } from '../connectors/define.mjs';
import { screenNew, screenTitles, tidyLocations, screenBand } from '../domain/screening/screen.mjs';
import { bandOf } from '../domain/screening/band.mjs';
import { screenJds, jdRules } from '../domain/screening/jd.mjs';
import { loadMe } from '../domain/profile/index.mjs';
import { floorFor, globalFloorLpa } from '../domain/screening/prefs.mjs';
import { targetingFrom, searchTerms, experienceQuery } from '../domain/targeting/index.mjs';
import { scoreListings } from '../domain/scoring/index.mjs';
import { resolveBudget } from '../domain/budgets/index.mjs';
import { getCursor, setCursor } from '../domain/fetch/cursors.mjs';
import { dedupeListings } from '../domain/fetch/dedupe.mjs';
import { rehomeListings } from '../domain/fetch/rehome.mjs';

export async function runStep(db, step, { connector, offline = false, args = [], log = console.error, query = null } = {}) {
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
    const runId = startRun(db, step, c.id, process.pid);
    log(`${step}: ${c.id}`);
    try {
      // query: what to search for, from the profile; pages: this board's fetch budget; cursor: where its last fetch stopped
      const pages = budgetOr(db, 'fetch.pages-per-run', c.id);
      results[c.id] = await impl({
        db, runId, offline, args, route, query, pages, log, connectorId: c.id,
        cursor: { get: (q = '') => getCursor(db, c.id, q), set: (v, q = '') => setCursor(db, c.id, q, v) },
      });
      finishRun(db, runId, 'ok', results[c.id]);
    } catch (err) {
      finishRun(db, runId, 'failed', { error: String(err.message ?? err) });
      results[c.id] = { error: String(err.message ?? err) };
    }
  }
  return { results, agentOnly };
}

const budgetOr = (db, key, board) => {
  try {
    return resolveBudget(db, key, board).value;
  } catch {
    return null;
  }
};

/** What every board's fetch searches for, from the profile. */
export function profileQuery(me) {
  const t = targetingFrom(me);
  return { terms: searchTerms(t), experience: experienceQuery(me, t), roles: t.roles, location: me.location ?? {}, authorizedIn: [].concat(me.work_authorization?.authorized_in ?? []) };
}

/** Every free check over what's on file: new titles, the JDs already read, the experience band. */
export async function screenAll(db, me = loadMe(), targeting = targetingFrom(me)) {
  const band = bandOf(me);
  const { all } = await boot();
  const route = await urlRouter();
  return tx(db, () => ({ // one transaction: hundreds of small writes otherwise each wait for the disk
    rehomed: rehomeListings(db, { known: [...all.keys()], route }),
    tidied: tidyLocations(db),
    titles: screenTitles(db, targeting),
    screened: screenNew(db, { minimumInr: globalFloorLpa(me) * 100_000, band, floorFor: floorFor(db, me), targeting }),
    band: { [`${band.min}-${band.max} yrs`]: 1, ...screenBand(db, band) },
    jds: screenJds(db, jdRules(me, band)),
  }));
}

export async function find(db, opts = {}) {
  const me = loadMe();
  const targeting = targetingFrom(me);
  const out = await runStep(db, 'find', { ...opts, query: profileQuery(me) });
  out.duplicates = dedupeListings(db);
  Object.assign(out, await screenAll(db, me, targeting));
  out.scored = scoreListings(db, { me, targeting, connector: opts.connector ?? null }).scored;
  if (opts.research !== false && !opts.offline) {
    // research the companies behind the best new jobs, so their scores and outreach can use it
    const { researchCompanies } = await import('./company-research.mjs');
    out.research = await researchCompanies(db, { log: opts.log ?? (() => {}) });
  }
  if (opts.triage !== false) {
    // Each board sends on its best and freshest new jobs, up to its fetch budget (fetch.per-run).
    const { triage } = await import('./triage.mjs');
    const boards = opts.connector ? [opts.connector]
      : db.prepare(`SELECT DISTINCT connector FROM listings WHERE status = 'seen'`).all().map((r) => r.connector);
    out.triage = {};
    for (const b of boards) {
      const limit = opts.triageLimit ?? budgetOr(db, 'fetch.per-run', b.replace(/^ats:.*/, 'ats')) ?? 20;
      const r = await triage(db, { limit, connector: b, log: opts.log, me, targeting });
      if (r.considered) out.triage[b] = r;
    }
    out.rescored = scoreListings(db, { me, targeting, connector: opts.connector ?? null }).scored; // JDs read in triage
  }
  return out;
}

export const research = (db, opts = {}) => runStep(db, 'research', opts);
