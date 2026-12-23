// What a session needs to know before it starts working, gathered by code into one read: the run,
// what's left of each limit, sign-ins, unfinished claims, the search, the profile facts forms ask for,
// each board's card script and playbook, and the top of its queue. Without it a session spends its
// first dozen turns asking for these one at a time.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { REPO_ROOT } from '../config/paths.mjs';
import { getSetting } from '../db/settings.mjs';
import { pending, remaining } from '../domain/applications/gates.mjs';
import { queue } from '../domain/applications/tracker.mjs';
import { resolvePlaybook } from '../domain/flows/index.mjs';
import { experience, loadMe, unknowns } from '../domain/profile/index.mjs';
import { boardPrefs } from '../domain/screening/prefs.mjs';
import { bandOf } from '../domain/screening/band.mjs';
import { targetingFrom, searchTerms } from '../domain/targeting/index.mjs';
import { getLogin } from '../libs/platform-signin/index.mjs';
import { cardScript } from '../connectors/cards.mjs';

const read = (path) => readFileSync(isAbsolute(path) ? path : join(REPO_ROOT, path), 'utf8').trim();

/** Drop what a form can't use: nulls, unanswered fields (listed separately), empty groups. */
export function compact(v) {
  if (Array.isArray(v)) return v.map(compact).filter((x) => x !== undefined);
  if (v && typeof v === 'object') {
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, compact(x)]).filter(([, x]) => x !== undefined));
    return Object.keys(out).length ? out : undefined;
  }
  return v === null || v === '' || v === 'ASK' ? undefined : v;
}

/** The profile facts forms ask for, as one line of JSON, plus the fields still unknown. */
export function profileFacts(me = loadMe(), on = new Date()) {
  const { eeo_and_sensitive: _sensitive, ...facts } = me;
  const days = Number(me.notice?.contractual_days);
  const start = new Date(on.getTime() + (Number.isFinite(days) ? days : 0) * 86_400_000);
  return {
    facts: { ...compact(facts), computed: { experience: experience(me, on), earliest_start: start.toISOString().slice(0, 10), today: on.toISOString().slice(0, 10) } },
    ask: unknowns(me),
  };
}

export function bandText(band) {
  return `${band.min}-${band.max} years${band.strictMin ? `, and the posting's own minimum must be ${band.min} or more` : ', any range that overlaps it'}`;
}

function boardSection(db, run, me, c, { queueLimit, inline }) {
  const lines = [`## ${c.id} (${c.label})`];
  const left = remaining(db, run, c.id);
  lines.push(left.left > 0 ? `Can still submit: ${left.left} (${left.limit})` : `No submits left (${left.limit}): skip this board`);
  if (c.requiresLogin) {
    const l = getLogin(db, c.id);
    lines.push(`Sign-in: last check said ${l.state}${l.at ? ` (${l.at.slice(0, 10)})` : ''}. Page that opens only when signed in: ${c.loginCheckUrl ?? c.loginUrl}`);
  }
  const p = boardPrefs(db, me, c.id);
  if (p.min_lpa) lines.push(`Pay floor: ${p.min_lpa} LPA`);
  if (p.apply_all) lines.push('apply_all is on: apply to every related role in the band, not only strong fits');
  const q = queue(db, { connector: c.id, limit: queueLimit });
  if (q.length) lines.push(`Queue, newest first:\n${q.map((r) => `- ${[r.posted, r.title, r.company, r.location].filter(Boolean).join(' | ')} | ${r.url}`).join('\n')}`);
  const script = cardScript(c.descriptor.cards);
  if (script) lines.push(`Card script (run it on a results page):\n${script}`);
  const book = resolvePlaybook(c, 'apply');
  if (book) {
    const own = book.source === 'yours' ? " (the user's own version: follow it over the defaults)" : '';
    lines.push(inline ? `Playbook${own}:\n${read(book.path)}` : `Playbook${own}: ${book.path} (read it when you reach this board)`);
  }
  return lines.join('\n');
}

/**
 * @param {{ runId: number, connectors: object[], me?: object, queueLimit?: number }} o
 * One or two boards get their playbooks in full; with more, each is read when its turn comes.
 */
export function runBrief(db, { runId, connectors, me = loadMe(), queueLimit = connectors.length > 2 ? 10 : 25 }) {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`no run ${runId}`);
  const t = targetingFrom(me);
  const kill = getSetting(db, 'kill');
  const open = pending(db);
  const { facts, ask } = profileFacts(me);
  return [
    `# Brief for run ${run.id}${run.dry_run ? ' (DRY RUN: never click the final submit)' : ''}`,
    kill ? `VEYRO IS STOPPED (${kill}): do nothing but report.` : null,
    open.length
      ? `Unfinished claims, settle these first:\n${open.map((p) => `- application ${p.id}: ${p.role} at ${p.company} (${p.connector}) ${p.url}`).join('\n')}`
      : 'Unfinished claims: none.',
    `Roles: ${t.roles.join(', ')}. Experience band: ${bandText(bandOf(me))}.`,
    `Search for, in order: ${searchTerms(t).join(', ')}.`,
    `Profile facts: ${JSON.stringify(facts)}`,
    ask.length ? `Unknown (never guess; a form that requires one is NeedsInput): ${ask.join(', ')}` : null,
    ...connectors.map((c) => boardSection(db, run, me, c, { queueLimit, inline: connectors.length <= 2 })),
  ].filter(Boolean).join('\n\n');
}

/** The brief for a scan of one list-only board: what to search for, and how. */
export function scanBrief(db, { connector: c, me = loadMe() }) {
  const t = targetingFrom(me);
  const book = resolvePlaybook(c, 'find');
  const script = cardScript(c.descriptor.cards);
  const kill = getSetting(db, 'kill');
  return [
    `# Brief for the scan of ${c.id} (${c.label})`,
    kill ? `VEYRO IS STOPPED (${kill}): do nothing but report.` : null,
    `Roles: ${t.roles.join(', ')}. Experience band: ${bandText(bandOf(me))}. Search for, in order: ${searchTerms(t).join(', ')}.`,
    `Where the user would work: ${me.location?.open_to ?? 'see profile/me.yml'}`,
    script ? `Card script (run it on a results page):\n${script}` : null,
    book ? `Playbook${book.source === 'yours' ? " (the user's own version: follow it over the defaults)" : ''}:\n${read(book.path)}` : null,
  ].filter(Boolean).join('\n\n');
}

/** A skill's instructions without its front matter, to put in a prompt directly. */
export function skillText(name) {
  const file = join('.claude', 'skills', name, 'SKILL.md');
  if (!existsSync(join(REPO_ROOT, file))) throw new Error(`no skill "${name}"`);
  return read(file).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}
