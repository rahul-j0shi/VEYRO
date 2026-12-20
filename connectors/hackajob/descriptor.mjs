import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'hackajob',
  label: 'hackajob',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://hackajob.com', // rebranded as Archer (2026-12)
    requiresLogin: true,
    signedInCheck: 'https://user.hackajob.com/', // opens only when signed in
    hosts: ['hackajob\\.'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
