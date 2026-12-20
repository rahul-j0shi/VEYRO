import { defineDescriptor } from '../../src/connectors/define.mjs';

// A public job feed, read as code through the vendored engine's "remotive" provider.
export default defineDescriptor({
  id: 'remotive',
  label: 'Remotive',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none', // jobs here apply on the company's own site
  site: { home: 'https://remotive.com', requiresLogin: false, hosts: ['remotive\\.com'] },
  flows: { find: 'code' },
  terms: { automation: 'allowed', source: 'https://remotive.com/api/remote-jobs', checked: '2026-12-20', note: 'A public feed published for programs to read.' },
  inject: ['budgets'],
});
