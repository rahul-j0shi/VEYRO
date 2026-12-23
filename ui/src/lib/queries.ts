// SQL shared by several pages, so a count and the list it links to never disagree.

/** The job (alias l) has no application that went anywhere: failed and unanswered ones can be tried again. */
export const NOT_APPLIED = `NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`;
export const QUEUE_WHERE = `l.status = 'fit' AND ${NOT_APPLIED}`;

/** The order runs work in: newest posting first; must-apply, then the score, break ties within a day. */
export const FRESHEST_FIRST = `COALESCE(substr(l.posted_at, 1, 10), substr(l.first_seen_at, 1, 10)) DESC, (l.priority = 'must_apply') DESC, COALESCE(s.total, -1) DESC, l.id DESC`;

/** Applications that were sent, whatever came of them. */
export const SENT = `('Applied','Responded','Assessment','Interview','Offer','Hired','Rejected')`;
export const INTERVIEWING = `('Assessment','Interview','Offer')`;
export const BLOCKED = `('NeedsInput','NeedsConsent')`;

export const OUTREACH_OPEN = `('needs_you','drafted')`;
export const OUTREACH_OUT = `('sent','invite_sent','replied')`;

/** The user's day a timestamp falls on. Dates without a time (or at midnight UTC) stay the day they say. */
export const localDay = (col: string) => `(CASE WHEN length(${col}) <= 10 OR substr(${col}, 12, 8) = '00:00:00' THEN substr(${col}, 1, 10) ELSE date(${col}, 'localtime') END)`;

/** Steps of a find started here (one per source) are shown on that run's own page, not as runs of their own. */
export const parentOf = (r: string) => `(SELECT MAX(p.id) FROM runs p WHERE p.kind = 'cli' AND p.pipeline = 'find' AND ${r}.kind IS NULL AND ${r}.connector IS NOT NULL
  AND p.id < ${r}.id AND p.started_at <= ${r}.started_at AND (p.finished_at IS NULL OR ${r}.started_at <= p.finished_at))`;
