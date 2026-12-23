// Words for the codes the database stores. Every badge, filter and count reads them from here.
const STATUS: Record<string, string> = {
  // jobs
  new: 'new', seen: 'to triage', fit: 'fit', maybe: 'maybe', skip: 'skipped', applied: 'applied', stale: 'stale', closed: 'closed',
  // applications
  NeedsInput: 'needs an answer', NeedsConsent: 'needs your consent', External: 'on company site', DryRun: 'dry run',
  Submitting: 'submitting', SKIP: 'skipped', Failed: 'failed',
  // outreach
  needs_you: 'to write', drafted: 'draft', sending: 'sending', sent: 'sent', invite_sent: 'invite sent', dm_drafted: 'DM drafted',
};
export const statusLabel = (s: string | null | undefined) => (s ? STATUS[s] ?? s : '—');
export const statusOptions = (codes: string[]) => codes.map((s) => [s, statusLabel(s)] as [string, string]);

export const KIND: Record<string, string> = {
  email_application: 'application email', email_referral: 'referral ask', email_cold: 'cold email', follow_up: 'follow-up',
  connect_note: 'LinkedIn note', dm_draft: 'LinkedIn DM',
};
export const PIPELINE: Record<string, string> = { find: 'Find jobs', apply: 'Scan & Apply', reachout: 'Reach out', logins: 'Sign-in check', research: 'Research' };
export const pipelineLabel = (p: string) => PIPELINE[p] ?? p;
