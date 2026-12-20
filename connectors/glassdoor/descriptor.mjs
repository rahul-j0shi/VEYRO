import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'glassdoor',
  label: 'Glassdoor India',
  kind: 'board',
  status: 'beta',
  resumeMode: 'profile',
  site: {
    home: 'https://www.glassdoor.co.in/Job/index.htm',
    requiresLogin: true,
    signedInCheck: 'https://www.glassdoor.co.in/member/profile/index.htm', // opens only when signed in
    hosts: ['glassdoor\\.'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
