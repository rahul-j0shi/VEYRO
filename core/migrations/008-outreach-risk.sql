-- How sure we are an email address exists, from the mailbox check (pipelines/verify-email.mjs):
-- 'verified' the mail server confirmed the mailbox; 'risky' the domain accepts any address,
-- and that kind of address bounced about half the time. NULL: not checked.
ALTER TABLE outreach ADD COLUMN risk TEXT CHECK (risk IN ('verified', 'risky') OR risk IS NULL);
