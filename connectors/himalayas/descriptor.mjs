import { defineDescriptor } from '../../src/connectors/define.mjs';

// A public job feed, read as code through the vendored engine's "himalayas" provider.
export default defineDescriptor({
  id: 'himalayas',
  label: 'Himalayas',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none', // jobs here apply on the company's own site
  site: { home: 'https://himalayas.app', requiresLogin: false, hosts: ['himalayas\\.app'] },
  flows: { find: 'code' },
  terms: { automation: 'allowed', source: 'https://himalayas.app/jobs/api', checked: '2026-12-20', note: 'A public feed published for programs to read.' },
  inject: ['budgets'],
});
