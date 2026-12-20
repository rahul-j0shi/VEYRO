-- Saved run settings that start with one click ("Morning sweep: Naukri, LinkedIn, dry run").
CREATE TABLE run_presets (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  pipeline     TEXT NOT NULL CHECK (pipeline IN ('find','research','apply','reachout','logins')),
  params_json  TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  last_run_at  TEXT
);
