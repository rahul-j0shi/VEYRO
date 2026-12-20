import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'linkedin',
  label: 'LinkedIn (Easy Apply, connection notes, DMs)',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.linkedin.com/jobs',
    requiresLogin: true,
    signedInCheck: 'https://www.linkedin.com/feed/', // opens only when signed in
    hosts: ['linkedin\\.com'],
  },
  flows: {
    find: 'flows/jobs.md', // job search, newest first, inside the experience band
    apply: 'flows/jobs.md', // Easy Apply only
    people: 'flows/posts.md', // hiring posts -> email / DM leads for outreach
    send: 'flows/send.md', // connection notes and DMs, through the outreach gates
  },
  // LinkedIn's User Agreement (section 8.2) bans bots and automated methods, and LinkedIn restricts
  // accounts it catches. Off until you turn it on; browser only, at a human pace.
  // a human pace on a board that bans automation
  budgets: { 'applications.per-day': 10, 'applications.min-gap-seconds': 60 },
  terms: { automation: 'forbidden', source: 'https://www.linkedin.com/legal/user-agreement', checked: '2026-12-20', note: 'Bans scrapers, bots and automated methods to access the service, add contacts or send messages.' },
  inject: ['signin', 'budgets'],
});
