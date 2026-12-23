import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'hirist',
  label: 'Hirist',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.hirist.com',
    requiresLogin: true,
    signedInCheck: 'https://www.hirist.com/', // opens only when signed in
    hosts: ['hirist\\.'],
  },
  cards: { item: 'a[href*="/j/"]' },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
