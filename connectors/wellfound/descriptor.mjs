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
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
