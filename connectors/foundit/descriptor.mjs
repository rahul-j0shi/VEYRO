import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'foundit',
  label: 'Foundit (ex-Monster India)',
  kind: 'board',
  status: 'beta',
  resumeMode: 'profile',
  site: {
    home: 'https://www.foundit.in',
    requiresLogin: true,
    signedInCheck: 'https://www.foundit.in/seeker/dashboard', // opens only when signed in
    hosts: ['foundit\\.in', 'monsterindia\\.'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
