import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'yc',
  label: 'Y Combinator (companies, founders, Work at a Startup jobs)',
  kind: 'directory',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.workatastartup.com',
    requiresLogin: true,
    signedInCheck: 'https://www.workatastartup.com/companies', // opens only when signed in
    // Queue entries link to ycombinator.com job pages; Apply continues on workatastartup.com.
    approvals: ['https://www.ycombinator.com/jobs'],
    hosts: ['ycombinator\\.com', 'workatastartup\\.com'],
  },
  flows: {
    research: 'code', // company directory and founders, from public YC pages
    find: 'code', // newest postings from the public /jobs pages; --full harvests every company
    apply: 'flows/board.md', // Work at a Startup, signed in
  },
  // Work at a Startup: "limit of 5 applications per week" on the account.
  budgets: { 'applications.per-week': 5 },
  inject: ['signin', 'budgets'],
  notes: 'Research and find are code (public YC pages, cached under profile/data/yc). Apply needs a signed-in YC account.',
});
