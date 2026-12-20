import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'google-jobs',
  label: 'Google Jobs (list only)',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none',
  site: {
    home: 'https://www.google.com/search?q=software+engineer+jobs&ibp=htl;jobs',
    hosts: [],
  },
  flows: {
    find: 'flows/board.md',
  },
  inject: ['signin', 'budgets'],
});
