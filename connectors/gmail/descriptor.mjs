import { defineDescriptor } from '../../src/connectors/define.mjs';

// The email channel: application, referral, cold and follow-up emails from the user's own
// Gmail, with the chosen resume attached. Loads only when Gmail credentials are in .env.
export default defineDescriptor({
  id: 'gmail',
  label: 'Gmail (SMTP send, IMAP drafts and replies)',
  kind: 'channel',
  status: 'stable',
  resumeMode: 'attachment',
  flows: {
    draft: 'code', // save to Gmail drafts, unsent
    send: 'code', // send through the outreach gates (daily cap, per-hour cadence, gap + jitter, quiet hours)
  },
  inject: ['mail', 'budgets'],
  notes: 'Needs GMAIL_USER and GMAIL_APP_PASSWORD in .env (an app password, never the account password).',
});
