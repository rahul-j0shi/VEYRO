import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { describeProfile, fieldInfo, SECTIONS } from '../src/domain/profile/schema.mjs';
import { experience } from '../src/domain/profile/index.mjs';
import { REPO_ROOT } from '../src/config/paths.mjs';

const example = load(readFileSync(join(REPO_ROOT, 'profile.example', 'me.yml'), 'utf8'));

test('the example profile is a template: the essentials are still to fill in', () => {
  const d = describeProfile(example);
  assert.deepEqual(d.sections.map((s) => s.id).slice(0, 3), ['identity', 'contact', 'location']);
  for (const p of ['identity.full_name', 'contact.email', 'experience.full_time_start', 'compensation.minimum_lpa']) assert.ok(d.setup.includes(p), p);
  const basics = d.sections.find((s) => s.id === 'identity');
  assert.equal(basics.title, 'Basics');
  assert.ok(basics.ask > 0 && basics.filled + basics.ask <= basics.total);
  assert.ok(!d.sections.some((s) => s.id === 'eeo_and_sensitive'), 'sensitive policy is not a form section');
});

test('every field gets a plain label, listed or not', () => {
  assert.equal(fieldInfo('contact.email').label, 'Email');
  assert.equal(fieldInfo('skills.years.python').label, 'Years of python');
  assert.match(fieldInfo('education.degrees.class_12.score').hint, /percentage/);
  assert.equal(fieldInfo('location.some_new_field').label, 'Some new field');
  assert.ok(SECTIONS.every((s) => s.title && s.about));
});

test('experience is unknown, not NaN, while the start date is ASK', () => {
  assert.equal(experience(example).months, null);
  assert.equal(experience({ experience: { full_time_start: '2024-08-01' } }, new Date('2026-08-15')).integer, 2);
});
