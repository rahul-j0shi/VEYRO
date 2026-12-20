-- Resume matching: what each variant targets (roles, skills, industries from its front
-- matter), and why an application used the variant it did.
ALTER TABLE resume_variants ADD COLUMN match_json TEXT;
ALTER TABLE applications ADD COLUMN resume_reason TEXT;
