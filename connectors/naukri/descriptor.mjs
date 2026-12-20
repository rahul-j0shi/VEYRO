import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'naukri',
  label: 'Naukri',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.naukri.com',
    requiresLogin: true,
    signedInCheck: 'https://www.naukri.com/mnjuser/homepage', // opens only when signed in
    hosts: ['naukri\\.com'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
