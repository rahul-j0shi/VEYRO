import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'naukri',
  label: 'Naukri',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://www.naukri.com',
    requiresLogin: true,
    signedInCheck: 'https://www.naukri.com/mnjuser/homepage', // opens only when signed in
    hosts: ['naukri\\.com'],
  },
  cards: { item: '.srp-jobtuple-wrapper', title: 'a.title', link: 'a.title', company: '.comp-name' },
  flows: {
    find: 'flows/board.md',
    apply: 'flows/board.md',
  },
  // Naukri's terms ban "automated means to crawl and/or scrape content". Off until you turn it on.
  // a human pace on a board that bans automation
  budgets: { 'applications.per-day': 10, 'applications.min-gap-seconds': 60 },
  terms: { automation: 'forbidden', source: 'https://www.naukri.com/termsconditions', checked: '2026-12-20', note: 'Bans automated means to crawl or scrape, and access except through its own interfaces.' },
  inject: ['signin', 'budgets'],
});
