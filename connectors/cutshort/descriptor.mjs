import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'cutshort',
  label: 'Cutshort',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://cutshort.io/profile/all-jobs',
    requiresLogin: true,
    signedInCheck: 'https://cutshort.io/profile/all-jobs', // opens only when signed in
    hosts: ['cutshort\\.io'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
