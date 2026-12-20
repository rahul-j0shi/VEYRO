-- The top of a posting's experience range ("2-5 years" -> 5), so the 2-3 year
-- band can exclude roles meant only for freshers ("0-1 years").
ALTER TABLE listings ADD COLUMN max_years REAL;
