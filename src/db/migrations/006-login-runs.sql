-- A run type for the sign-in check: a short Claude Code window that opens each board's
-- signed-in page and records login:<board>. SQLite can't alter a CHECK, so rebuild runs
-- (the runner turns foreign keys off around migrations).

CREATE TABLE runs_new (
  id            INTEGER PRIMARY KEY,
  pipeline      TEXT NOT NULL CHECK (pipeline IN ('research','find','apply','reachout','import','resume','logins')),
  connector     TEXT,
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','partial','failed')),
  summary_json  TEXT,
  log_text      TEXT,
  caps_json     TEXT,
  dry_run       INTEGER NOT NULL DEFAULT 0,
  kind          TEXT,
  pid           INTEGER,
  params_json   TEXT,
  cost_usd      REAL
);
INSERT INTO runs_new (id, pipeline, connector, started_at, finished_at, status, summary_json, log_text, caps_json, dry_run, kind, pid, params_json, cost_usd)
  SELECT id, pipeline, connector, started_at, finished_at, status, summary_json, log_text, caps_json, dry_run, kind, pid, params_json, cost_usd FROM runs;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
