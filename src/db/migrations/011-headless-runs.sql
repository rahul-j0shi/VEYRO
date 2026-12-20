-- Runs started from the UI can run Claude Code headless. Anything the run wants a yes for
-- (Claude in Chrome on the run's sites, a command outside the allowed list) becomes an
-- 'approval' prompt in the Inbox: done = allowed, skipped = denied. SQLite can't alter a
-- CHECK, so rebuild prompts (the runner turns foreign keys off around migrations).
CREATE TABLE prompts_new (
  id           INTEGER PRIMARY KEY,
  run_id       INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('question','action','approval')),
  text         TEXT NOT NULL,
  connector    TEXT,
  url          TEXT,
  save_to      TEXT,
  answer       TEXT,
  status       TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','answered','done','skipped','expired')),
  detail_json  TEXT,                -- approvals: { scope, tool, input }
  created_at   TEXT NOT NULL,
  answered_at  TEXT
);
INSERT INTO prompts_new (id, run_id, kind, text, connector, url, save_to, answer, status, created_at, answered_at)
  SELECT id, run_id, kind, text, connector, url, save_to, answer, status, created_at, answered_at FROM prompts;
DROP TABLE prompts;
ALTER TABLE prompts_new RENAME TO prompts;
CREATE INDEX prompts_status ON prompts(status, created_at);

-- The Claude Code session behind an agent run (to resume it), and how it was started.
ALTER TABLE runs ADD COLUMN session_id TEXT;
ALTER TABLE runs ADD COLUMN launcher TEXT;
