import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'uplers',
  label: 'Uplers (remote, India talent)',
  kind: 'board',
  status: 'beta',
  resumeMode: 'profile',
  site: {
    home: 'https://platform.uplers.com/talent/joinus', // talent.uplers.com now redirects to the employer site
    requiresLogin: true,
    signedInCheck: 'https://platform.uplers.com/talent/joinus', // opens only when signed in
    hosts: ['uplers\\.com'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
