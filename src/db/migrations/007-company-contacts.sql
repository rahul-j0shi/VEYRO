-- Published email addresses for a company, each with the place it was found.
-- Only addresses a page or repository actually shows: nothing is guessed from a name pattern.
-- status 'excluded' keeps what was seen but out of outreach (personal / off-domain / no-reply).
CREATE TABLE company_contacts (
  id            INTEGER PRIMARY KEY,
  company_id    INTEGER NOT NULL REFERENCES companies(id),
  email         TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('generic','person')),
  person_name   TEXT,
  person_title  TEXT,
  source_kind   TEXT NOT NULL,          -- website | github-org | github-commit | security.txt | yc | manual
  source_url    TEXT NOT NULL,
  evidence      TEXT,                   -- the text around the address, as found
  status        TEXT NOT NULL DEFAULT 'found' CHECK (status IN ('found','excluded')),
  note          TEXT,
  found_at      TEXT NOT NULL,
  UNIQUE (company_id, email)
);
CREATE INDEX company_contacts_company ON company_contacts(company_id);

-- What we learned about a company before writing to it: the role we target, why it fits,
-- and the evidence from Rahul's CV that answers what the JD asks for.
CREATE TABLE company_research (
  company_id     INTEGER PRIMARY KEY REFERENCES companies(id),
  target_role    TEXT,
  target_url     TEXT,
  eligibility    TEXT,                  -- who may apply (location / visa), as the posting states it
  fit_summary    TEXT,
  evidence_json  TEXT,                  -- [{ jd_asks, rahul_did, source }]
  crawled_at     TEXT,
  researched_at  TEXT
);
