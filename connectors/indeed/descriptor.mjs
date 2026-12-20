import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'indeed',
  label: 'Indeed India',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://in.indeed.com',
    requiresLogin: true,
    signedInCheck: 'https://myjobs.indeed.com/', // opens only when signed in
    hosts: ['indeed\\.'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
