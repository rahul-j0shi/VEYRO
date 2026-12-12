import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../core/screen.mjs';

test('drops titles, 5+ years and pay under the floor', () => {
  assert.equal(judge({ title: 'Staff Backend Engineer' }).verdict, 'DROP');
  assert.equal(judge({ title: 'Engineering Manager' }).verdict, 'DROP');
  assert.equal(judge({ title: 'Frontend Developer' }).verdict, 'DROP');
  assert.equal(judge({ title: 'Backend Engineer', min_years: 5 }).verdict, 'DROP');
  assert.equal(judge({ title: 'Data Engineer', salary_text: '600000-1000000 INR' }).verdict, 'DROP');
  assert.equal(judge({ title: 'Data Engineer', salary_text: '8 - 12 LPA' }).verdict, 'DROP');
});

test('keeps fits, flags stretches', () => {
  assert.deepEqual(judge({ title: 'AI Engineer', location: 'Bengaluru, India', min_years: 2 }), { verdict: 'KEEP', reason: 'India' });
  assert.equal(judge({ title: 'Backend Engineer', location: 'Remote', min_years: 4 }).verdict, 'DROP', '4+ is above the 2-3 band');
  assert.equal(judge({ title: 'Senior Data Engineer', location: 'Pune' }).verdict, 'STRETCH');
  assert.match(judge({ title: 'Backend Engineer', location: 'Remote (United Kingdom)' }).reason, /another country/);
  assert.match(judge({ title: 'Backend Engineer', location: 'Berlin, Germany' }).reason, /sponsorship/);
  assert.equal(judge({ title: 'Data Engineer', salary_text: '2500000-5000000 INR' }).verdict, 'KEEP');
});
