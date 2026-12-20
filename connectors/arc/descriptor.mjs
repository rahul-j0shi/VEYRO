import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'arc',
  label: 'Arc.dev (remote)',
  kind: 'board',
  status: 'beta',
  resumeMode: 'profile',
  site: {
    home: 'https://arc.dev/remote-jobs',
    requiresLogin: true,
    signedInCheck: 'https://arc.dev/', // opens only when signed in
    hosts: ['arc\\.dev'],
  },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
