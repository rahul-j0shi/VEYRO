-- Runs started from the UI: their process and parameters, a live event log,
-- and prompts that pause a run until Rahul answers in the UI.

ALTER TABLE runs ADD COLUMN kind TEXT;            -- 'agent' (a Claude session) | 'cli' (a veyro command)
ALTER TABLE runs ADD COLUMN pid INTEGER;          -- process group to stop
ALTER TABLE runs ADD COLUMN params_json TEXT;     -- what the UI asked for (boards, caps, dry run)
ALTER TABLE runs ADD COLUMN cost_usd REAL;        -- model spend reported by the session

CREATE TABLE run_events (
  id      INTEGER PRIMARY KEY,
  run_id  INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  at      TEXT NOT NULL,
  level   TEXT NOT NULL CHECK (level IN ('info','progress','tool','warn','error','done')),
  text    TEXT NOT NULL
);
CREATE INDEX run_events_run ON run_events(run_id, id);

-- A run that needs Rahul (a question, a CAPTCHA, a sign-in) waits on one of these.
CREATE TABLE prompts (
  id           INTEGER PRIMARY KEY,
  run_id       INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('question','action')),
  text         TEXT NOT NULL,
  connector    TEXT,
  url          TEXT,
  save_to      TEXT,               -- 'me:<dotted.path>' writes profile/me.yml, 'bank' appends to the answer bank
  answer       TEXT,
  status       TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','answered','done','skipped','expired')),
  created_at   TEXT NOT NULL,
  answered_at  TEXT
);
CREATE INDEX prompts_status ON prompts(status, created_at);
