import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageProps, listingFrom } from '../connectors/yc/fresh.mjs';

test('reads the props YC puts in data-page', () => {
  const props = { jobPostings: [{ id: 1, title: 'Backend Engineer' }] };
  const body = `<div data-page="${JSON.stringify({ component: 'X', props }).replace(/"/g, '&quot;')}"></div>`;
  assert.deepEqual(pageProps(body), props);
  assert.equal(pageProps('<html></html>'), null);
});

test('a posting becomes a dated YC listing', () => {
  const at = new Date('2026-12-13T10:00:00Z');
  const row = listingFrom({ id: 7, url: '/companies/acme/jobs/7-backend', title: 'Backend Engineer', companyName: 'Acme',
    location: 'Bengaluru, KA, IN', minExperience: '3+ years', createdAt: '8 days', salaryRange: '₹30L - ₹50L' },
  { job: { description: 'Build APIs' } }, at);
  assert.equal(row.url, 'https://www.ycombinator.com/companies/acme/jobs/7-backend');
  assert.equal(row.posted_at, '2026-12-05');
  assert.equal(row.region, 'india');
  assert.equal(row.min_years, 3);
  assert.equal(row.jd_text, 'Build APIs');
});
