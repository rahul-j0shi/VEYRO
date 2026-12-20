import { now, normalizeCompany, upsertListing, tx } from '../../db/index.mjs';
import { parseYearsRange, regionOf, ageToDate } from '../../utils/listing.mjs';
import { inBand, DEFAULT_BAND, payMaxInr } from '../screening/band.mjs';
import { draftBudget, BudgetError } from '../outreach/index.mjs';

const DAY = 86_400_000;
const STOP = new Set(['senior', 'sr', 'junior', 'jr', 'i', 'ii', 'iii', 'the', 'and', 'of', 'a', 'an', 'for', 'in', 'at', 'remote', 'india', 'hybrid', 'onsite']);

const tokens = (title) =>
  new Set(String(title ?? '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').split(' ').filter((t) => t && !STOP.has(t)));

export function similarTitle(a, b) {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return false;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  return inter / Math.min(x.size, y.size) >= 0.6;
}

const daysAgo = (iso, at) => (at - new Date(iso).getTime()) / DAY;

// The sweep skill's cooldown rules. Returns { ok, reasons[] }.
export function check(db, { company, title, url, email, person }, at = Date.now()) {
  const reasons = [];
  const key = normalizeCompany(company);

  if (url) {
    const hit = db.prepare(`SELECT a.status, a.applied_at FROM applications a JOIN listings l ON l.id = a.listing_id
      WHERE l.url = ? AND a.status NOT IN ('SKIP','Discarded','NeedsInput','NeedsConsent','External','DryRun','Failed','Evaluated')`).get(url);
    if (hit) reasons.push(`already ${hit.status} for this URL`);
  }

  if (key) {
    const rows = db.prepare(`SELECT company_name, role, applied_at, created_at FROM applications
      WHERE status IN ('Submitting','Applied','Responded','Assessment','Interview','Offer')`).all()
      .filter((r) => normalizeCompany(r.company_name) === key);
    const recent14 = rows.filter((r) => daysAgo(r.applied_at ?? r.created_at, at) <= 14);
    if (recent14.length >= 2) reasons.push(`${recent14.length} applications to ${company} in the last 14 days (max 2)`);
    const same = rows.find((r) => daysAgo(r.applied_at ?? r.created_at, at) <= 30 && similarTitle(r.role, title));
    if (same) reasons.push(`applied to "${same.role}" at ${company} within 30 days`);
  }

  for (const target of [email, person].filter(Boolean)) {
    const o = db.prepare(`SELECT kind, created_at FROM outreach WHERE lower(target_address) = lower(?)
      AND status NOT IN ('skipped') ORDER BY created_at DESC LIMIT 1`).get(target);
    if (o && daysAgo(o.created_at, at) <= 30) reasons.push(`contacted ${target} (${o.kind}) within 30 days`);
  }

  if (key && (email || person)) {
    const ref = db.prepare(`SELECT o.created_at FROM outreach o JOIN companies c ON c.id = o.company_id
      WHERE c.normalized_name = ? AND o.kind IN ('email_referral') ORDER BY o.created_at DESC LIMIT 1`).get(key);
    if (ref && daysAgo(ref.created_at, at) <= 30) reasons.push(`referral already asked at ${company} within 30 days`);
  }

  return { ok: reasons.length === 0, reasons };
}

// Statuses a direct record may write. 'Applied' from a flow goes through gates.claim/confirm;
// only channel 'manual' (Rahul applied by hand) may record it directly.
const RECORDABLE = new Set(['Evaluated', 'Speculative', 'Applied', 'SKIP', 'NeedsInput', 'NeedsConsent', 'External']);
export const LIFECYCLE = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded'];

export function recordApplication(db, a) {
  if (!a.company || !a.role || !a.status) throw new Error('application needs company, role, status');
  if (!RECORDABLE.has(a.status)) throw new Error(`record can't write "${a.status}"; use claim/confirm or set-status`);
  if (a.status === 'Applied' && a.channel !== 'manual') {
    throw new Error('flows submit through "veyro claim" + "veyro confirm"; record Applied only with channel "manual"');
  }
  const t = now();
  let listingId = a.listing_id ?? null;
  if (!listingId && a.url) {
    listingId = upsertListing(db, {
      connector: a.connector ?? 'manual', url: a.url, company_name: a.company, title: a.role,
      location: a.location ?? null, apply_method: a.apply_method ?? 'unknown', jd_text: a.jd_text ?? null,
    }).id;
  }
  const variant = a.resume ? db.prepare('SELECT id FROM resume_variants WHERE slug = ?').get(a.resume)?.id ?? null : null;
  const appliedAt = a.status === 'Applied' ? (a.applied_at ?? t) : null;
  const id = Number(db.prepare(`INSERT INTO applications (listing_id, company_name, role, connector, channel, resume_variant_id,
      status, score, location, applied_at, interview_at, confirmation_text, notes, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    listingId, a.company, a.role, a.connector ?? null, a.channel ?? 'board', variant, a.status, a.score ?? null,
    a.location ?? null, appliedAt, a.interview_at ?? null, a.confirmation ?? null, a.notes ?? null, t, t).lastInsertRowid);
  db.prepare('INSERT INTO application_events (application_id, status, note, at) VALUES (?,?,?,?)').run(id, a.status, a.notes ?? null, t);
  if (listingId && a.status === 'Applied') db.prepare(`UPDATE listings SET status = 'applied' WHERE id = ?`).run(listingId);
  if (listingId && a.status === 'SKIP') {
    db.prepare(`UPDATE listings SET status = 'skip', skip_reason = COALESCE(?, skip_reason) WHERE id = ?`).run(a.notes ?? null, listingId);
  }
  return id;
}

const OUTREACH_KINDS = new Set(['email_application', 'email_referral', 'email_cold', 'connect_note', 'dm_draft', 'follow_up']);

export function recordOutreach(db, o) {
  if (!OUTREACH_KINDS.has(o.kind)) throw new Error(`unknown outreach kind "${o.kind}"`);
  if (!o.target || !o.body || !o.status) throw new Error('outreach needs target, body, status');
  const companyId = o.company ? db.prepare('SELECT id FROM companies WHERE normalized_name = ?').get(normalizeCompany(o.company))?.id ?? null : null;
  const listingId = o.url ? db.prepare('SELECT id FROM listings WHERE url = ?').get(o.url)?.id ?? null : null;
  const variant = o.resume ? db.prepare('SELECT id FROM resume_variants WHERE slug = ?').get(o.resume)?.id ?? null : null;
  const t = now();
  const personId = o.person_id ?? null;
  const drafted = o.status !== 'needs_you';
  if (o.status === 'drafted') {
    const budget = draftBudget(db);
    if (!budget.ok) throw new BudgetError(budget.reasons);
  }
  return Number(db.prepare(`INSERT INTO outreach (kind, company_id, person_id, listing_id, target_name, target_address, subject, body_md,
      resume_variant_id, status, provider_ref, parent_id, created_at, sent_at, drafted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    o.kind, companyId, personId, listingId, o.name ?? null, o.target, o.subject ?? null, o.body, variant, o.status,
    o.provider_ref ?? null, o.parent_id ?? null, t, ['sent', 'invite_sent'].includes(o.status) ? t : null, drafted ? t : null).lastInsertRowid);
}

export function recordQuestion(db, q) {
  if (!q.question) throw new Error('question needs text');
  const listingId = q.url ? db.prepare('SELECT id FROM listings WHERE url = ?').get(q.url)?.id ?? null : null;
  return Number(db.prepare('INSERT INTO open_questions (question, connector, listing_id, created_at) VALUES (?,?,?,?)')
    .run(q.question, q.connector ?? null, listingId, now()).lastInsertRowid);
}

// Fit listings not yet applied to, best first.
// Hard rule: newest openings first, on every board. A posting's date where the source gives one,
// else the day VEYRO first saw it; must-apply and fit score only break ties within a day.
export const FRESHEST_FIRST = `COALESCE(substr(l.posted_at, 1, 10), substr(l.first_seen_at, 1, 10)) DESC, (l.priority = 'must_apply') DESC, l.fit_score DESC, l.id DESC`;

export function queue(db, { connector, region, priority, limit = 25 } = {}) {
  const where = [`l.status = 'fit'`, `NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`];
  const args = [];
  if (connector) { where.push('l.connector = ?'); args.push(connector); }
  if (region) { where.push('l.region = ?'); args.push(region); }
  if (priority) { where.push('l.priority = ?'); args.push(priority); }
  return db.prepare(`SELECT l.id, l.connector, l.company_name AS company, l.title, l.location, l.region, l.priority,
      l.fit_score AS score, l.url, l.apply_url, COALESCE(substr(l.posted_at, 1, 10), substr(l.first_seen_at, 1, 10)) AS posted
      FROM listings l WHERE ${where.join(' AND ')} ORDER BY ${FRESHEST_FIRST} LIMIT ?`).all(...args, limit);
}

// Lifecycle updates after a submit (a reply, an interview, an offer, a rejection).
export function setStatus(db, id, status, note = null) {
  if (!LIFECYCLE.includes(status)) throw new Error(`status must be one of ${LIFECYCLE.join(', ')}`);
  const app = db.prepare('SELECT id FROM applications WHERE id = ?').get(Number(id));
  if (!app) throw new Error(`no application ${id}`);
  const t = now();
  db.prepare('UPDATE applications SET status = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?').run(status, note, t, app.id);
  db.prepare('INSERT INTO application_events (application_id, status, note, at) VALUES (?,?,?,?)').run(app.id, status, note, t);
  return { id: app.id, status };
}


// Every job a board pass looks at, in one call per page of results:
// [{ connector, url, company, title, location, years, salary, status: 'fit'|'maybe'|'skip', reason, apply_method, jd_text }]
// The band is enforced here too: a card whose stated years fall outside it is stored as a skip.
// One job, one row: a Work at a Startup link (workatastartup.com/jobs/<id>) is the same job as the
// ycombinator.com page VEYRO already holds under that id. Return the URL already on file.
export function canonicalUrl(db, url) {
  const id = String(url ?? '').match(/workatastartup\.com\/jobs\/(\d+)/)?.[1];
  if (!id) return url;
  return db.prepare(`SELECT url FROM listings WHERE connector = 'yc' AND external_id = ? ORDER BY id LIMIT 1`).get(id)?.url ?? url;
}

export function recordListings(db, items, band = DEFAULT_BAND, runId = null, { floorFor = null } = {}) {
  if (!Array.isArray(items)) throw new Error('record listings needs a JSON array');
  const counts = { new: 0, updated: 0, fit: 0, skip: 0, band: 0 };
  tx(db, () => {
    for (const it of items) {
      if (!it.url || !it.connector) throw new Error('each listing needs url and connector');
      it.url = canonicalUrl(db, it.url);
      const range = parseYearsRange(it.years);
      const b = inBand(it.min_years ?? range.min, it.max_years ?? range.max, band, it.salary ?? null);
      let status = ['fit', 'maybe', 'skip', 'seen'].includes(it.status) ? it.status : 'seen';
      let reason = it.reason ?? null;
      if (!b.ok && status !== 'skip') {
        status = 'skip';
        reason = `band: ${b.reason}`;
        counts.band++;
      }
      // the board's own pay floor (min_lpa:<board>, else the global one)
      const pay = payMaxInr(it.salary ?? null);
      if (floorFor && status !== 'skip' && pay !== null && pay < floorFor(it.connector)) {
        status = 'skip';
        reason = `pay: ${it.salary} below the ${it.connector} floor`;
        counts.pay = (counts.pay ?? 0) + 1;
      }
      const { id, isNew } = upsertListing(db, {
        connector: it.connector, url: it.url, company_name: it.company ?? null, title: it.title ?? null,
        location: it.location ?? null, region: regionOf(it.location), salary_text: it.salary ?? null,
        min_years: it.min_years ?? range.min, max_years: it.max_years ?? range.max,
        apply_method: it.apply_method ?? 'unknown', jd_text: it.jd_text ?? null, status,
        posted_at: /^\d{4}-\d{2}-\d{2}/.test(it.posted ?? '') ? it.posted.slice(0, 10) : ageToDate(it.posted),
        fit_reason: status === 'skip' ? null : reason, skip_reason: status === 'skip' ? reason : null,
      }, runId);
      if (!isNew) {
        db.prepare(`UPDATE listings SET status = ?, fit_reason = CASE WHEN ? = 'skip' THEN fit_reason ELSE COALESCE(?, fit_reason) END,
            skip_reason = CASE WHEN ? = 'skip' THEN ? ELSE skip_reason END
          WHERE id = ? AND status NOT IN ('applied')`).run(status, status, reason, status, reason, id);
      }
      counts[isNew ? 'new' : 'updated']++;
      if (status === 'skip') counts.skip++;
      if (status === 'fit') counts.fit++;
    }
  });
  return counts;
}
