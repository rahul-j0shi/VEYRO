// Outreach lifecycle and gates. A lead (needs_you) is written into a draft
// (drafted), claimed (sending), and closed with what happened (sent, invite_sent,
// dm_drafted, failed, ...). Claims enforce the kill switch, 30-day no-repeat
// contact, one referral ask per company per 30 days, daily caps and pacing.
// Every limit comes from the budgets resolver (src/domain/budgets): outreach.per-day,
// outreach.per-hour, outreach.min-gap-seconds (+ jitter), outreach.quiet-hours, drafts.per-day.
import { now, normalizeCompany } from '../../db/index.mjs';
import { getSetting } from '../../db/settings.mjs';
import { BUDGETS, resolveBudget, quietWindow, jitterSeconds } from '../budgets/index.mjs';
import { loadConfig } from '../../config/index.mjs';

const DAY = 86_400_000;
const CHANNEL = {
  email_application: 'email', email_referral: 'email', email_cold: 'email', follow_up: 'email',
  connect_note: 'linkedin_invite', dm_draft: 'linkedin_dm',
};
// Kept for callers that read the old constants; the values live in BUDGETS now.
export const OUTREACH_DEFAULTS = Object.freeze(Object.fromEntries(['email', 'linkedin_invite', 'linkedin_dm'].map((c) => [c, {
  capPerDay: BUDGETS['outreach.per-day'].default[c],
  minGapSeconds: BUDGETS['outreach.min-gap-seconds'].default[c],
}])));
// Statuses that mean the person was (or is being) contacted.
const CONTACTED = `('sending','sent','invite_sent','dm_drafted','replied')`;

export const channelOf = (kind) => CHANNEL[kind];

export function listOutreach(db, { status, kind, limit = 50 } = {}) {
  const where = [];
  const args = [];
  if (status) { where.push('o.status = ?'); args.push(status); }
  if (kind) { where.push('o.kind = ?'); args.push(kind); }
  return db.prepare(`SELECT o.id, o.kind, o.status, o.target_name AS name, o.target_address AS target, o.subject,
      c.name AS company, l.title AS role, l.url, v.slug AS resume, o.created_at, o.sent_at, o.error,
      substr(o.body_md, 1, 400) AS body
    FROM outreach o LEFT JOIN companies c ON c.id = o.company_id LEFT JOIN listings l ON l.id = o.listing_id
    LEFT JOIN resume_variants v ON v.id = o.resume_variant_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.created_at DESC LIMIT ?`).all(...args, limit);
}

const DAY_MS = 86_400_000;

/** May another new draft be written now? drafts.per-day counts drafts first written in the last 24h. */
export function draftBudget(db, at = Date.now(), extra = 1) {
  const b = resolveBudget(db, 'drafts.per-day');
  const used = db.prepare('SELECT COUNT(*) AS n FROM outreach WHERE drafted_at >= ?').get(new Date(at - DAY_MS).toISOString()).n;
  const ok = b.value == null || used + extra <= b.value;
  return { ok, used, limit: b.value, source: b.source,
    reasons: ok ? [] : [`${used} drafts written in the last 24h (drafts.per-day ${b.value}, ${b.source})`] };
}

export class BudgetError extends Error {
  constructor(reasons) {
    super(reasons.join('; '));
    this.name = 'BudgetError';
    this.reasons = reasons;
  }
}

// Write (or rewrite) the message for a lead: { subject, body, resume, kind }
export function draftOutreach(db, id, d) {
  const row = db.prepare('SELECT * FROM outreach WHERE id = ?').get(Number(id));
  if (!row) throw new Error(`no outreach ${id}`);
  if (!['needs_you', 'drafted', 'failed'].includes(row.status)) throw new Error(`outreach ${id} is ${row.status}; only leads and drafts can be rewritten`);
  if (!d.body) throw new Error('draft needs body');
  const kind = d.kind ?? row.kind;
  if (channelOf(kind) === 'email' && !(d.subject ?? row.subject) && !row.parent_id) throw new Error('an email draft needs a subject');
  if (kind === 'connect_note' && d.body.length > 200) throw new Error(`connection notes are 200 characters max (this one is ${d.body.length})`);
  const variant = d.resume ? db.prepare('SELECT id FROM resume_variants WHERE slug = ?').get(d.resume)?.id : row.resume_variant_id;
  if (d.resume && !variant) throw new Error(`no resume variant "${d.resume}"`);
  if (!row.drafted_at) {
    const budget = draftBudget(db);
    if (!budget.ok) throw new BudgetError(budget.reasons);
  }
  db.prepare(`UPDATE outreach SET kind = ?, subject = ?, body_md = ?, resume_variant_id = ?, status = 'drafted', error = NULL,
      drafted_at = COALESCE(drafted_at, ?) WHERE id = ?`)
    .run(kind, d.subject ?? row.subject, d.body, variant ?? null, now(), row.id);
  return { id: row.id, status: 'drafted' };
}

export function claimOutreach(db, id, at = Date.now()) {
  const row = db.prepare(`SELECT o.*, c.normalized_name AS company_key FROM outreach o
    LEFT JOIN companies c ON c.id = o.company_id WHERE o.id = ?`).get(Number(id));
  if (!row) throw new Error(`no outreach ${id}`);
  if (row.status !== 'drafted') return { ok: false, reasons: [`outreach ${id} is ${row.status}; write the draft first`] };

  const kill = getSetting(db, 'kill');
  if (kill) return { ok: false, reasons: [`kill switch is on: ${kill} (veyro go to clear)`] };

  const reasons = [];
  const since30 = new Date(at - 30 * DAY).toISOString();
  const prior = db.prepare(`SELECT kind, status FROM outreach WHERE id != ? AND lower(target_address) = lower(?)
    AND status IN ${CONTACTED} AND COALESCE(sent_at, created_at) >= ? LIMIT 1`).get(row.id, row.target_address, since30);
  if (prior) reasons.push(`${row.target_address} was contacted in the last 30 days (${prior.kind}, ${prior.status})`);

  if (row.kind === 'email_referral' && row.company_key) {
    const ref = db.prepare(`SELECT 1 FROM outreach o JOIN companies c ON c.id = o.company_id WHERE o.id != ? AND c.normalized_name = ?
      AND o.kind = 'email_referral' AND o.status IN ${CONTACTED} AND COALESCE(o.sent_at, o.created_at) >= ?`).get(row.id, row.company_key, since30);
    if (ref) reasons.push('a referral was already asked at this company in the last 30 days');
  }

  const channel = channelOf(row.kind);
  const kinds = Object.keys(CHANNEL).filter((k) => CHANNEL[k] === channel).map((k) => `'${k}'`).join(',');
  const SENT = `kind IN (${kinds}) AND status IN ('sending','sent','invite_sent','dm_drafted')`;

  const day = resolveBudget(db, 'outreach.per-day', channel);
  const today = db.prepare(`SELECT COUNT(*) AS n FROM outreach WHERE ${SENT} AND sent_at >= ?`).get(new Date(at - DAY).toISOString()).n;
  if (day.value != null && today >= day.value) reasons.push(`${channel}: ${today} in the last 24h (daily cap ${day.value}, ${day.source})`);

  const quiet = quietWindow(resolveBudget(db, 'outreach.quiet-hours', channel).value, at, loadConfig().timezone);
  if (quiet.quiet) reasons.push(`${channel}: quiet hours (outreach.quiet-hours), sending resumes in ${Math.ceil(quiet.endsInSeconds / 60)} min`);
  if (reasons.length) return { ok: false, reasons };

  // Cadence: at most N an hour; the wait is until the oldest send in the hour ages out.
  const hour = resolveBudget(db, 'outreach.per-hour', channel);
  if (hour.value != null) {
    const sends = db.prepare(`SELECT sent_at FROM outreach WHERE ${SENT} AND sent_at >= ? ORDER BY sent_at`).all(new Date(at - 3_600_000).toISOString());
    if (sends.length >= hour.value) {
      const wait = Math.max(1, Math.ceil((Date.parse(sends[sends.length - hour.value].sent_at) + 3_600_000 - at) / 1000));
      return { ok: false, reasons: [`cadence: ${sends.length} ${channel} in the last hour (outreach.per-hour ${hour.value}), wait ${wait}s`], retry_after_seconds: wait };
    }
  }

  // Pacing: the minimum gap plus a stable per-message jitter, so sends don't land on a fixed beat.
  const base = resolveBudget(db, 'outreach.min-gap-seconds', channel).value ?? 0;
  const gap = base > 0 ? base + jitterSeconds(resolveBudget(db, 'outreach.jitter-seconds', channel).value ?? 0, `outreach:${row.id}`) : 0;
  const last = db.prepare(`SELECT MAX(sent_at) AS t FROM outreach WHERE ${SENT}`).get().t;
  if (last) {
    const wait = Math.ceil(gap - (at - Date.parse(last)) / 1000);
    if (wait > 0) return { ok: false, reasons: [`pacing: wait ${wait}s before the next ${channel}`], retry_after_seconds: wait };
  }

  // sent_at holds the claim time until confirm replaces it with the send time.
  db.prepare(`UPDATE outreach SET status = 'sending', sent_at = ? WHERE id = ?`).run(new Date(at).toISOString(), row.id);
  return { ok: true, outreach: row.id, channel };
}

const OUTREACH_OUTCOMES = new Set(['sent', 'invite_sent', 'dm_drafted', 'drafted', 'failed', 'skipped', 'needs_you']);

export function confirmOutreach(db, id, o) {
  const row = db.prepare('SELECT * FROM outreach WHERE id = ?').get(Number(id));
  if (!row) throw new Error(`no outreach ${id}`);
  if (row.status !== 'sending') throw new Error(`outreach ${id} is ${row.status}, not sending`);
  if (!OUTREACH_OUTCOMES.has(o.status)) throw new Error(`status must be one of ${[...OUTREACH_OUTCOMES].join(', ')}`);
  const contacted = ['sent', 'invite_sent', 'dm_drafted'].includes(o.status);
  db.prepare(`UPDATE outreach SET status = ?, provider_ref = COALESCE(?, provider_ref), attachment_name = COALESCE(?, attachment_name),
      error = ?, sent_at = ? WHERE id = ?`).run(o.status, o.provider_ref ?? null, o.attachment_name ?? null, o.error ?? null,
    contacted ? now() : null, row.id);
  return { id: row.id, status: o.status };
}

// Outreach rows stuck in 'sending' (a crash mid-send): check the channel before retrying.
export const pendingOutreach = (db) =>
  db.prepare(`SELECT id, kind, target_address AS target, sent_at AS claimed_at FROM outreach WHERE status = 'sending'`).all();

export function markReplied(db, address, at = now()) {
  const r = db.prepare(`UPDATE outreach SET status = 'replied' WHERE lower(target_address) = lower(?) AND status IN ('sent','invite_sent','dm_drafted')`).run(address);
  return Number(r.changes);
}

export const companyKey = normalizeCompany;

// Emails sent `days`+ ago with no reply and no follow-up yet become one follow-up lead each.
// One follow-up, followup.after-days later (default 7), same thread.
export function createDueFollowups(db, days = resolveBudget(db, 'followup.after-days').value ?? 7, at = Date.now()) {
  const cutoff = new Date(at - days * DAY).toISOString();
  const due = db.prepare(`SELECT o.* FROM outreach o WHERE o.status = 'sent' AND o.kind IN ('email_application','email_referral','email_cold')
    AND o.sent_at <= ? AND NOT EXISTS (SELECT 1 FROM outreach f WHERE f.parent_id = o.id)`).all(cutoff);
  const t = now();
  const ins = db.prepare(`INSERT INTO outreach (kind, company_id, person_id, listing_id, target_name, target_address, body_md, status, parent_id, created_at)
    VALUES ('follow_up', ?, ?, ?, ?, ?, ?, 'needs_you', ?, ?)`);
  return due.map((o) => Number(ins.run(o.company_id, o.person_id, o.listing_id, o.target_name, o.target_address,
    `Follow-up to: ${o.subject}`, o.id, t).lastInsertRowid));
}
