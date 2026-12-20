-- VEYRO schema. One SQLite file (data/veyro.db, gitignored) holds every record
-- and every generated artifact: markdown as TEXT, PDFs and other binaries as BLOB.
-- Timestamps are ISO-8601 UTC strings. *_json columns hold JSON text.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_version (
  version     INTEGER PRIMARY KEY,
  applied_at  TEXT NOT NULL
);

-- Pipeline runs: one row per execution of research / find / apply / reachout.
CREATE TABLE IF NOT EXISTS runs (
  id            INTEGER PRIMARY KEY,
  pipeline      TEXT NOT NULL CHECK (pipeline IN ('research','find','apply','reachout','import','resume')),
  connector     TEXT,                       -- null when the run spans several
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','partial','failed')),
  summary_json  TEXT,                       -- totals per connector, shortfall reasons
  log_text      TEXT
);

CREATE TABLE IF NOT EXISTS companies (
  id               INTEGER PRIMARY KEY,
  name             TEXT NOT NULL,
  normalized_name  TEXT NOT NULL UNIQUE,    -- lowercased, punctuation-stripped
  website          TEXT,
  source           TEXT NOT NULL,           -- 'yc', 'ats', 'board', 'manual'
  yc_id            TEXT UNIQUE,
  yc_batch         TEXT,
  yc_status        TEXT,
  yc_page          TEXT,
  hiring           INTEGER,                 -- 0/1, as last seen
  team_size        INTEGER,
  founded          INTEGER,
  location         TEXT,
  country          TEXT,
  industries       TEXT,
  tags             TEXT,
  linkedin         TEXT,
  github           TEXT,
  one_liner        TEXT,
  description      TEXT,
  ats_provider     TEXT,                    -- greenhouse / lever / ashby / ... when known
  ats_board_url    TEXT,
  extra_json       TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

-- Founders, recruiters, hiring managers, referrers.
CREATE TABLE IF NOT EXISTS people (
  id           INTEGER PRIMARY KEY,
  company_id   INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  title        TEXT,
  role         TEXT NOT NULL DEFAULT 'founder' CHECK (role IN ('founder','recruiter','hiring_manager','employee','other')),
  linkedin     TEXT,
  twitter      TEXT,
  email        TEXT,
  bio          TEXT,
  source       TEXT NOT NULL,
  extra_json   TEXT,
  created_at   TEXT NOT NULL,
  UNIQUE (company_id, name)
);

-- Every job posting VEYRO has ever seen, from any connector. Dedupe key: url.
CREATE TABLE IF NOT EXISTS listings (
  id              INTEGER PRIMARY KEY,
  connector       TEXT NOT NULL,            -- 'yc', 'linkedin', 'naukri', 'ats:greenhouse', ...
  external_id     TEXT,
  url             TEXT NOT NULL UNIQUE,
  apply_url       TEXT,
  company_id      INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  company_name    TEXT,
  title           TEXT,
  location        TEXT,
  region          TEXT CHECK (region IN ('india','remote','abroad') OR region IS NULL),
  work_mode       TEXT,                     -- onsite / hybrid / remote
  employment_type TEXT,
  salary_text     TEXT,
  min_years       REAL,
  visa_text       TEXT,
  apply_method    TEXT NOT NULL DEFAULT 'unknown' CHECK (apply_method IN ('in_platform','external','email','dm','unknown')),
  posted_at       TEXT,
  jd_text         TEXT,                     -- archived verbatim JD (career-ops JD-archival rule)
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','seen','fit','maybe','skip','applied','stale','closed')),
  priority        TEXT CHECK (priority IN ('must_apply','maybe','second_look','unread') OR priority IS NULL),
  fit_score       REAL,
  fit_reason      TEXT,
  skip_reason     TEXT,
  fingerprint     TEXT,
  source_run_id   INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  first_seen_at   TEXT NOT NULL,
  last_seen_at    TEXT NOT NULL,
  extra_json      TEXT
);
CREATE INDEX IF NOT EXISTS listings_company ON listings(company_id);
CREATE INDEX IF NOT EXISTS listings_status  ON listings(status);
CREATE INDEX IF NOT EXISTS listings_conn    ON listings(connector, external_id);

-- Fit decisions, one row per stage (zero-token prescore, Haiku triage, full eval).
CREATE TABLE IF NOT EXISTS screenings (
  id          INTEGER PRIMARY KEY,
  listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  stage       TEXT NOT NULL CHECK (stage IN ('prefilter','prescore','triage','eval')),
  verdict     TEXT NOT NULL,                -- KEEP/STRETCH/DROP, PASS/MAYBE/FAIL, ...
  score       REAL,
  reason      TEXT,
  model       TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS screenings_listing ON screenings(listing_id);

-- Every file-like artifact, stored as content: reports, JDs, CV PDFs/HTML,
-- cover letters, screenshots, profile snapshots.
CREATE TABLE IF NOT EXISTS documents (
  id            INTEGER PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('report','jd','cv_pdf','cv_html','cv_md','cover_letter','screenshot','profile_snapshot','other')),
  title         TEXT NOT NULL,
  mime          TEXT NOT NULL,              -- text/markdown, application/pdf, text/html, image/png
  content_text  TEXT,                       -- set for text documents
  content_blob  BLOB,                       -- set for binary documents
  sha256        TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  source_path   TEXT,                       -- where it was imported from, if anywhere
  listing_id    INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL,
  CHECK ((content_text IS NULL) <> (content_blob IS NULL)),
  UNIQUE (kind, sha256)
);

-- The two fixed resume variants. Rendered once, reused for every application.
CREATE TABLE IF NOT EXISTS resume_variants (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,        -- 'data-ai', 'backend'
  label        TEXT NOT NULL,
  content_md   TEXT NOT NULL,
  content_html TEXT,
  content_pdf  BLOB,
  pdf_sha256   TEXT,
  ats_score    INTEGER,
  keywords     TEXT,                        -- JSON array the variant picker matches against
  is_default   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

-- Which variant currently sits on each board's profile (boards without
-- per-application upload). Re-sync only when pdf_sha256 changes.
CREATE TABLE IF NOT EXISTS board_resume_sync (
  connector          TEXT PRIMARY KEY,
  resume_variant_id  INTEGER NOT NULL REFERENCES resume_variants(id),
  synced_sha256      TEXT NOT NULL,
  synced_at          TEXT NOT NULL,
  filename_on_board  TEXT
);

-- The tracker. Statuses are career-ops's canonical states.
CREATE TABLE IF NOT EXISTS applications (
  id                 INTEGER PRIMARY KEY,
  listing_id         INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  company_id         INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  company_name       TEXT NOT NULL,
  role               TEXT NOT NULL,
  connector          TEXT,                  -- board it went through
  channel            TEXT NOT NULL DEFAULT 'board' CHECK (channel IN ('board','ats','email','referral','dm','manual')),
  resume_variant_id  INTEGER REFERENCES resume_variants(id),
  status             TEXT NOT NULL CHECK (status IN ('Evaluated','Speculative','Applied','Responded','Assessment','Interview','Offer','Hired','Rejected','Discarded','SKIP','NeedsInput','NeedsConsent','External')),
  score              REAL,
  location           TEXT,
  applied_at         TEXT,
  interview_at       TEXT,
  confirmation_text  TEXT,                  -- the board's own success message
  notes              TEXT,
  legacy_number      INTEGER,               -- career-ops tracker '#'
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS applications_company ON applications(company_name);

CREATE TABLE IF NOT EXISTS application_events (
  id              INTEGER PRIMARY KEY,
  application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  status          TEXT NOT NULL,
  note            TEXT,
  at              TEXT NOT NULL
);

-- Emails, LinkedIn notes and DMs. Never sent without the flow's rules allowing it.
CREATE TABLE IF NOT EXISTS outreach (
  id                 INTEGER PRIMARY KEY,
  kind               TEXT NOT NULL CHECK (kind IN ('email_application','email_referral','email_cold','connect_note','dm_draft','follow_up')),
  company_id         INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  person_id          INTEGER REFERENCES people(id) ON DELETE SET NULL,
  listing_id         INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  target_name        TEXT,
  target_address     TEXT NOT NULL,         -- email address or LinkedIn profile URL
  subject            TEXT,
  body_md            TEXT NOT NULL,
  resume_variant_id  INTEGER REFERENCES resume_variants(id),
  status             TEXT NOT NULL CHECK (status IN ('drafted','sent','invite_sent','dm_drafted','needs_you','skipped','replied','bounced')),
  provider_ref       TEXT,                  -- Gmail draft id / message id
  created_at         TEXT NOT NULL,
  sent_at            TEXT
);
CREATE INDEX IF NOT EXISTS outreach_target ON outreach(target_address);

-- Required form questions the answer bank didn't cover (sweep skill, report table 10).
CREATE TABLE IF NOT EXISTS open_questions (
  id          INTEGER PRIMARY KEY,
  question    TEXT NOT NULL,
  connector   TEXT,
  listing_id  INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  answer      TEXT,
  created_at  TEXT NOT NULL,
  answered_at TEXT
);
