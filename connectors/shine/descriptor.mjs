import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'shine',
  label: 'Shine',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.shine.com',
    requiresLogin: true,
    signedInCheck: 'https://www.shine.com/myshine/home/', // opens only when signed in
    hosts: ['shine\\.com'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
