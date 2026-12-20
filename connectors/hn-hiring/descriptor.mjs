import { defineDescriptor } from '../../src/connectors/define.mjs';

// A public job feed, read as code through the vendored engine's "hackernews" provider.
export default defineDescriptor({
  id: 'hn-hiring',
  label: 'Hacker News: Who is hiring',
  kind: 'board',
  status: 'beta',
  resumeMode: 'none', // jobs here apply on the company's own site
  site: { home: 'https://news.ycombinator.com', requiresLogin: false, hosts: ['news\\.ycombinator\\.com'] },
  flows: { find: 'code' },
  terms: { automation: 'allowed', source: 'https://hn.algolia.com/api', checked: '2026-12-20', note: 'A public feed published for programs to read.' },
  inject: ['budgets'],
});
