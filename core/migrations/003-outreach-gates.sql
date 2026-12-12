-- Gates for outreach: 'sending' (claimed, send pending) and 'failed' statuses,
-- the error a send hit, the attachment that went with it, and parent_id (the
-- message a follow-up replies to, so it lands in the same thread).

CREATE TABLE outreach_new (
  id                 INTEGER PRIMARY KEY,
  kind               TEXT NOT NULL CHECK (kind IN ('email_application','email_referral','email_cold','connect_note','dm_draft','follow_up')),
  company_id         INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  person_id          INTEGER REFERENCES people(id) ON DELETE SET NULL,
  listing_id         INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  target_name        TEXT,
  target_address     TEXT NOT NULL,
  subject            TEXT,
  body_md            TEXT NOT NULL,
  resume_variant_id  INTEGER REFERENCES resume_variants(id),
  status             TEXT NOT NULL CHECK (status IN ('needs_you','drafted','sending','sent','invite_sent','dm_drafted','failed','skipped','replied','bounced')),
  provider_ref       TEXT,
  attachment_name    TEXT,
  error              TEXT,
  parent_id          INTEGER REFERENCES outreach(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL,
  sent_at            TEXT
);

INSERT INTO outreach_new (id, kind, company_id, person_id, listing_id, target_name, target_address, subject, body_md,
    resume_variant_id, status, provider_ref, created_at, sent_at)
  SELECT id, kind, company_id, person_id, listing_id, target_name, target_address, subject, body_md,
    resume_variant_id, status, provider_ref, created_at, sent_at
  FROM outreach;

DROP TABLE outreach;
ALTER TABLE outreach_new RENAME TO outreach;
CREATE INDEX outreach_target ON outreach(target_address);
CREATE INDEX outreach_status ON outreach(status, kind, created_at);
