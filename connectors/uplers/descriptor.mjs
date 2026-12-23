import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'uplers',
  label: 'Uplers (remote, India talent)',
  kind: 'board',
  status: 'beta',
  resumeMode: 'profile',
  site: {
    home: 'https://platform.uplers.com/talent/joinus', // talent.uplers.com now redirects to the employer site
    requiresLogin: true,
    signedInCheck: 'https://platform.uplers.com/talent/joinus', // opens only when signed in
    hosts: ['uplers\\.com'],
  },
  cards: { // read on a real page, 2026-12-20; the first h6 can be the logo's initials
    item: '.jobCard', title: '.main h6', company: '.companyName', detail: '.jobDetailSection',
    ref: { find: '[id^="skills_"]', attr: 'id', prefix: 'skills_' },
    url: 'https://platform.uplers.com/talent/all-opportunities?activeJob={ref}',
    date: '^HR(?<d>\\d\\d)(?<m>\\d\\d)(?<y>\\d\\d)\\d{6}$',
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
