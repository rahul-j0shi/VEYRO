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
  inject: ['signin', 'budgets'],
});
