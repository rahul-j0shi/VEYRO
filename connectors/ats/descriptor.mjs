import { defineDescriptor } from '../../src/connectors/define.mjs';

// Company career pages on public ATSs (Greenhouse, Lever, Ashby, Workable, Workday,
// SmartRecruiters, Recruitee, BambooHR, ...). Any job URL no other connector claims lands here.
export default defineDescriptor({
  id: 'ats',
  label: 'Company career pages (public ATS boards)',
  kind: 'ats',
  status: 'stable',
  resumeMode: 'per-application',
  site: {
    // Hosts a run over the ATS queue needs Chrome approvals for.
    approvals: ['https://boards.greenhouse.io', 'https://jobs.lever.co', 'https://jobs.ashbyhq.com', 'https://apply.workable.com', 'https://myworkdayjobs.com'],
    hosts: [],
  },
  flows: {
    find: 'code', // career-ops's zero-token API scanner over profile/portals.yml
    apply: 'flows/apply.md', // a form fill in Chrome (file upload attaches the resume); Playwright as the fallback
  },
  terms: { automation: 'allowed', note: 'Public job-board APIs (Greenhouse, Lever, Ashby, ...) read at the engine\'s per-host pace.' },
  inject: ['budgets'],
  notes: 'Companies and title filters: profile/portals.yml. Career-site database: vendor/career-ops/employers/.',
});
