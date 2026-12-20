import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'instahyre',
  label: 'Instahyre',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.instahyre.com/candidate/opportunities/',
    requiresLogin: true,
    signedInCheck: 'https://www.instahyre.com/candidate/opportunities/', // opens only when signed in
    hosts: ['instahyre\\.com'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
