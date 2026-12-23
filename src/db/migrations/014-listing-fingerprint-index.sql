-- Finding a job's earlier copy reads listings by fingerprint (src/domain/fetch/dedupe.mjs). Without
-- an index each new job scanned the whole table: minutes of work on a database with 50,000 jobs.
CREATE INDEX IF NOT EXISTS listings_fingerprint ON listings(fingerprint);
