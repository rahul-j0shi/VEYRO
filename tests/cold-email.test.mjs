import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipientKind, firstName, renderCold } from '../src/domain/outreach/cold-email.mjs';

const core = { role: 'Backend Engineer', hook: 'a hook', open: 'I see Acme does X.', done: "I've done Y.", bring: ['A → B'], logistics: 'India' };
const founders = [{ name: 'Jane Doe' }];
const names = new Set(['jane', 'sam', 'ketaki']);

test('recipient kind follows the mailbox', () => {
  assert.equal(recipientKind('legal@acme.io', 'generic'), 'off_route');
  assert.equal(recipientKind('careers@acme.io', 'generic'), 'hiring');
  assert.equal(recipientKind('tech@acme.io', 'person'), 'team');
  assert.equal(recipientKind('jane@acme.io', 'person'), 'person');
});

test('a first name only from evidence', () => {
  assert.equal(firstName({ email: 'jd@acme.io', person_name: 'Jane Doe' }), 'Jane');
  assert.equal(firstName({ email: 'jane@acme.io' }, founders), 'Jane');
  assert.equal(firstName({ email: 'j.d.42@acme.io' }), null);
});

test('off-route inboxes are asked to forward', () => {
  const m = renderCold(core, 'Acme', { email: 'privacy@acme.io', kind: 'generic' }, founders);
  assert.match(m.subject, /^Please forward: /);
  assert.match(m.body, /^Hey Acme team,\n\nQuick one: I know privacy@ isn't where hiring happens/);
});

test('a non-founder person is asked to forward; a founder is not', () => {
  assert.match(renderCold(core, 'Acme', { email: 'sam@acme.io', kind: 'person' }, founders, { names }).body, /forward to whoever owns it/);
  assert.doesNotMatch(renderCold(core, 'Acme', { email: 'jane@acme.io', kind: 'person' }, founders).body, /forward to whoever owns it/);
});

test('policy inboxes are off-route; dotted and run-together names resolve from evidence', () => {
  for (const e of ['customerprivacy@acme.io', 'privacyappeals@acme.io', 'arbitration-opt-out@acme.io', 'accessibility-feedback@acme.io', 'pr@acme.io'])
    assert.equal(recipientKind(e, 'person'), 'off_route', e);
  assert.equal(firstName({ email: 'jane.doe@acme.io' }, [], names), 'Jane');
  assert.equal(firstName({ email: 'janedoe@acme.io' }, founders), 'Jane');
});

test('the sender voice comes from the profile file and renders exactly as before', async () => {
  const { loadColdVoice } = await import('../src/domain/outreach/cold-email.mjs');
  const { join } = await import('node:path');
  const { REPO_ROOT } = await import('../src/config/paths.mjs');
  const voice = loadColdVoice(join(REPO_ROOT, 'profile.example', 'outreach', 'cold-email.yml'));
  const m = renderCold({ ...core, done: 'I took a billing platform to its first customer.' }, 'Acme', { email: 'jane@acme.io', kind: 'person' }, founders, { voice });
  assert.match(m.body, /Quick context: 2\+ yrs at Example Co \(fintech SaaS\) across backend and data: data pipelines at ~10M events\/day\./);
  assert.match(m.body, /Stuff I build on my own:/);
  assert.match(m.body, /Your Name\nexample.com/);
  assert.doesNotMatch(renderCold(core, 'Acme', { email: 'jane@acme.io', kind: 'person' }, founders).body, /Quick context/);
  assert.throws(() => loadColdVoice('/nonexistent/cold-email.yml'), /copy profile.example\/outreach\/cold-email.yml/);
});

test('an inbox nobody is known behind is greeted as the team, never by its own name', () => {
  assert.equal(firstName({ email: 'ketaki@acme.io' }, [], names), 'Ketaki');
  for (const box of ['work', 'research', 'events', 'pay']) {
    assert.equal(firstName({ email: `${box}@acme.io` }, [], names), null);
    const m = renderCold(core, 'Acme', { email: `${box}@acme.io`, kind: 'person' }, founders, { names });
    assert.match(m.body, /^Hey Acme team,/);
    assert.equal(m.recipient, 'team');
  }
  for (const box of ['datenschutz', 'impressum', 'bugbounty', 'complaints', 'reclamations', 'responsible.disclosure', 'kyc'])
    assert.equal(recipientKind(`${box}@acme.io`, 'person'), 'off_route', box);
  assert.match(renderCold(core, 'Acme', { email: 'jd42@acme.io', kind: 'person', person_name: 'jd42' }, founders, { names }).body, /^Hi there,/);
});
