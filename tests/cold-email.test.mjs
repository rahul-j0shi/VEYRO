import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipientKind, firstName, renderCold } from '../src/domain/outreach/cold-email.mjs';

const core = { role: 'Backend Engineer', hook: 'a hook', open: 'I see Acme does X.', done: "I've done Y.", bring: ['A → B'], logistics: 'India' };
const founders = [{ name: 'Jane Doe' }];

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
  assert.match(renderCold(core, 'Acme', { email: 'sam@acme.io', kind: 'person' }, founders).body, /forward to whoever owns it/);
  assert.doesNotMatch(renderCold(core, 'Acme', { email: 'jane@acme.io', kind: 'person' }, founders).body, /forward to whoever owns it/);
});

test('policy inboxes are off-route; dotted and run-together names resolve from evidence', () => {
  for (const e of ['customerprivacy@acme.io', 'privacyappeals@acme.io', 'arbitration-opt-out@acme.io', 'accessibility-feedback@acme.io', 'pr@acme.io'])
    assert.equal(recipientKind(e, 'person'), 'off_route', e);
  assert.equal(firstName({ email: 'jane.doe@acme.io' }), 'Jane');
  assert.equal(firstName({ email: 'janedoe@acme.io' }, founders), 'Jane');
});
