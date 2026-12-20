-- A score out of 100 per job, with its parts and reasons (src/domain/scoring). The queue and
-- the fetch budget order by it. had_jd: 0 when it was scored before the JD was read, so it is
-- scored again once the JD arrives.
CREATE TABLE listing_scores (
  listing_id  INTEGER PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
  total       INTEGER NOT NULL,
  parts_json  TEXT NOT NULL,
  reasons     TEXT,
  had_jd      INTEGER NOT NULL DEFAULT 0,
  scored_at   TEXT NOT NULL
);
CREATE INDEX listing_scores_total ON listing_scores(total);

-- Where each board's last fetch got to, so the next one reads only what's new.
CREATE TABLE fetch_cursors (
  connector       TEXT NOT NULL,
  query           TEXT NOT NULL DEFAULT '',
  last_posted_at  TEXT,
  last_seen_ids   TEXT,             -- JSON array of the newest external ids seen
  fetched_at      TEXT NOT NULL,
  PRIMARY KEY (connector, query)
);
