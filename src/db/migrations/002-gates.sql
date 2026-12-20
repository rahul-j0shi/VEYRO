-- Gates for autonomous submits.
--   applications: 'Submitting' (claimed, click pending), 'DryRun', 'Failed' statuses;
--                 run_id (which run claimed it); answers_json (what the form was sent)
--   runs:         caps_json (per-board caps for this run), dry_run
--   settings:     key/value, e.g. the kill switch
-- SQLite can't change a CHECK in place, so applications is rebuilt (rows copied).
-- The runner disables foreign keys around this file so the rebuild doesn't
-- cascade into application_events or null out documents.application_id.

CREATE TABLE applications_new (
  id                 INTEGER PRIMARY KEY,
  listing_id         INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  company_id         INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  company_name       TEXT NOT NULL,
  role               TEXT NOT NULL,
  connector          TEXT,
  channel            TEXT NOT NULL DEFAULT 'board' CHECK (channel IN ('board','ats','email','referral','dm','manual')),
  resume_variant_id  INTEGER REFERENCES resume_variants(id),
  run_id             INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  status             TEXT NOT NULL CHECK (status IN ('Evaluated','Speculative','Submitting','Applied','DryRun','Failed','Responded','Assessment','Interview','Offer','Hired','Rejected','Discarded','SKIP','NeedsInput','NeedsConsent','External')),
  score              REAL,
  location           TEXT,
  applied_at         TEXT,
  interview_at       TEXT,
  confirmation_text  TEXT,
  answers_json       TEXT,
  notes              TEXT,
  legacy_number      INTEGER,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

INSERT INTO applications_new (id, listing_id, company_id, company_name, role, connector, channel, resume_variant_id,
    status, score, location, applied_at, interview_at, confirmation_text, notes, legacy_number, created_at, updated_at)
  SELECT id, listing_id, company_id, company_name, role, connector, channel, resume_variant_id,
    status, score, location, applied_at, interview_at, confirmation_text, notes, legacy_number, created_at, updated_at
  FROM applications;

DROP TABLE applications;
ALTER TABLE applications_new RENAME TO applications;
CREATE INDEX applications_company ON applications(company_name);
CREATE INDEX applications_run ON applications(run_id, connector);
CREATE INDEX applications_status ON applications(status, connector, created_at);

ALTER TABLE runs ADD COLUMN caps_json TEXT;
ALTER TABLE runs ADD COLUMN dry_run INTEGER NOT NULL DEFAULT 0;

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT,
  updated_at  TEXT NOT NULL
);
