import { defineDescriptor } from '../../src/connectors/define.mjs';

export default defineDescriptor({
  id: 'indeed',
  label: 'Indeed India',
  kind: 'board',
  status: 'stable',
  resumeMode: 'profile',
  site: {
    home: 'https://in.indeed.com',
    requiresLogin: true,
    signedInCheck: 'https://myjobs.indeed.com/', // opens only when signed in
    hosts: ['indeed\\.'],
  },
  // Indeed's terms: "Use of any automation, scripting, or bots to automate the Indeed Apply process
  // outside of Indeed's official vendors and tooling is prohibited." So VEYRO only reads Indeed
  // (off until you turn it on) and never applies there; apply on the company's own site instead.
  flows: {
    find: 'flows/board.md',
  },
  terms: { automation: 'forbidden', source: 'https://in.indeed.com/legal', checked: '2026-12-20', note: 'Bans automating Indeed Apply; VEYRO has no apply flow here.' },
  inject: ['signin', 'budgets'],
});
