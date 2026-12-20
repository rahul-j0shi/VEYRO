import { defineDescriptor } from '../../src/connectors/define.mjs';

// A public job feed, read as code through the vendored engine's "weworkremotely" provider.
export default defineDescriptor({
  id: 'weworkremotely',
  label: 'We Work Remotely',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none', // jobs here apply on the company's own site
  site: { home: 'https://weworkremotely.com', requiresLogin: false, hosts: ['weworkremotely\\.com'] },
  flows: { find: 'code' },
  terms: { automation: 'allowed', source: 'https://weworkremotely.com/remote-jobs.rss', checked: '2026-12-20', note: 'A public feed published for programs to read.' },
  inject: ['budgets'],
});
