// Copy connectors/_template to connectors/<your-id>/ and fill this in. The folder name and
// the id must match. Folders starting with "_" are never loaded. Guide: docs/connectors.md
import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'example-board', // kebab-case, same as the folder
  label: 'Example Board',
  kind: 'board', // board | ats | directory | channel
  status: 'beta', // beta until it has run end to end; then stable
  resumeMode: 'profile', // profile | per-application | attachment | none
  site: {
    home: 'https://jobs.example.com',
    requiresLogin: true,
    signedInCheck: 'https://jobs.example.com/me', // a page that loads only when signed in
    hosts: ['example\\.com'], // regexes; job URLs on these hosts belong to this connector
  },
  // How a results page shows its jobs (optional), as CSS selectors: src/connectors/cards.mjs
  cards: { item: '.job-card', title: 'h3', company: '.company' },
  flows: {
    find: 'flows/board.md', // a playbook Claude runs in Chrome...
    apply: 'flows/board.md',
    // research: 'code',    // ...or 'code', implemented in adapter.mjs
  },
  // Limits the site puts on an account (optional): see `veyro budgets keys`
  budgets: {},
  // Services this connector needs; it stays inactive until they exist
  inject: ['signin', 'budgets'],
  // Options users can set under connectors.<id> in veyro.config.yml (optional)
  config: {},
  notes: '',
});
