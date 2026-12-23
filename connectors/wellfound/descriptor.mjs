import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'wellfound',
  label: 'Wellfound',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://wellfound.com',
    requiresLogin: true,
    signedInCheck: 'https://wellfound.com/jobs', // opens only when signed in
    hosts: ['wellfound\\.com', 'angel\\.co'],
  },
  cards: { // job links only: climbing past these two ancestors mixes companies
    item: 'a[href*="/jobs/"]', within: 'div[class*="rounded-2xl"]', group: 'div[class*="rounded border"]',
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
