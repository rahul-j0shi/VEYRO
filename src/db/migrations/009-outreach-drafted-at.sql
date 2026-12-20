-- When a lead first became a draft, so the drafts.per-day budget can count drafts written
-- in the last 24 hours. Existing drafts count from when the lead was created.
ALTER TABLE outreach ADD COLUMN drafted_at TEXT;
UPDATE outreach SET drafted_at = created_at WHERE status <> 'needs_you';
CREATE INDEX outreach_drafted ON outreach(drafted_at);
