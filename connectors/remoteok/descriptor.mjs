import { defineDescriptor } from '../../src/connectors/define.mjs';

// A public job feed, read as code through the vendored engine's "remoteok" provider.
export default defineDescriptor({
  id: 'remoteok',
  label: 'RemoteOK',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none', // jobs here apply on the company's own site
  site: { home: 'https://remoteok.com', requiresLogin: false, hosts: ['remoteok\\.(com|io)'] },
  flows: { find: 'code' },
  terms: { automation: 'allowed', source: 'https://remoteok.com/api', checked: '2026-12-20', note: 'A public feed published for programs to read.' },
  inject: ['budgets'],
});
