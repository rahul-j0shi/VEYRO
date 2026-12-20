import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { setSetting, stop } from '../src/domain/applications/gates.mjs';
import { recordOutreach } from '../src/domain/applications/tracker.mjs';
import { draftOutreach, claimOutreach, confirmOutreach, pendingOutreach, markReplied, createDueFollowups } from '../src/domain/outreach/index.mjs';
import { buildMessage } from '../src/libs/platform-mail/index.mjs';

const freshDb = () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
  setSetting(db, 'min_gap_seconds:email', '0');
  setSetting(db, 'min_gap_seconds:linkedin_invite', '0');
  return db;
};
const lead = (db, target, kind = 'email_application') =>
  recordOutreach(db, { kind, target, body: 'post text', status: 'needs_you' });

test('a lead must be drafted before it can be claimed', () => {
  const db = freshDb();
  const id = lead(db, 'hr@acme.test');
  assert.equal(claimOutreach(db, id).ok, false);
  assert.throws(() => draftOutreach(db, id, { body: 'Hi' }), /subject/);
  draftOutreach(db, id, { subject: 'Application', body: 'Hi' });
  const c = claimOutreach(db, id);
  assert.equal(c.ok, true);
  assert.equal(c.channel, 'email');
  assert.equal(pendingOutreach(db).length, 1);
  assert.equal(confirmOutreach(db, id, { status: 'sent', provider_ref: '<m@x>' }).status, 'sent');
});

test('no second contact to the same address within 30 days', () => {
  const db = freshDb();
  const a = lead(db, 'hr@acme.test');
  draftOutreach(db, a, { subject: 's', body: 'b' });
  claimOutreach(db, a);
  confirmOutreach(db, a, { status: 'sent' });
  const b = lead(db, 'HR@acme.test');
  draftOutreach(db, b, { subject: 's', body: 'b' });
  const r = claimOutreach(db, b);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /contacted in the last 30 days/);
});

test('a failed send does not block a retry', () => {
  const db = freshDb();
  const a = lead(db, 'hr@acme.test');
  draftOutreach(db, a, { subject: 's', body: 'b' });
  claimOutreach(db, a);
  confirmOutreach(db, a, { status: 'failed', error: 'smtp down' });
  draftOutreach(db, a, { subject: 's', body: 'b' });
  assert.equal(claimOutreach(db, a).ok, true);
});

test('connection notes: 200 characters, daily invite cap', () => {
  const db = freshDb();
  setSetting(db, 'cap_per_day:linkedin_invite', '1');
  const a = lead(db, 'https://linkedin.com/in/a', 'connect_note');
  assert.throws(() => draftOutreach(db, a, { body: 'x'.repeat(201) }), /200 characters/);
  draftOutreach(db, a, { body: 'Hi A' });
  assert.equal(claimOutreach(db, a).ok, true);
  confirmOutreach(db, a, { status: 'invite_sent' });
  const b = lead(db, 'https://linkedin.com/in/b', 'connect_note');
  draftOutreach(db, b, { body: 'Hi B' });
  const r = claimOutreach(db, b);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /daily cap 1/);
});

test('kill switch stops outreach too', () => {
  const db = freshDb();
  const a = lead(db, 'hr@acme.test');
  draftOutreach(db, a, { subject: 's', body: 'b' });
  stop(db, 'pause');
  assert.match(claimOutreach(db, a).reasons.join(), /kill switch/);
});

test('a reply marks the outreach replied', () => {
  const db = freshDb();
  const a = lead(db, 'hr@acme.test');
  draftOutreach(db, a, { subject: 's', body: 'b' });
  claimOutreach(db, a);
  confirmOutreach(db, a, { status: 'sent' });
  assert.equal(markReplied(db, 'HR@ACME.test'), 1);
});

test('email message carries the resume PDF', () => {
  const m = buildMessage({ from: 'me@x.test', fromName: 'Me', to: 'hr@acme.test', subject: 'S', text: 'T',
    attachment: { filename: 'Me-Resume-Backend.pdf', content: Buffer.from('%PDF') } });
  assert.equal(m.attachments.length, 1);
  assert.equal(m.attachments[0].contentType, 'application/pdf');
  assert.equal(buildMessage({ from: 'a', to: 'b', subject: 's', text: 't' }).attachments.length, 0);
});

test('one follow-up per unanswered email, threaded, never two', () => {
  const db = freshDb();
  const a = lead(db, 'hr@acme.test');
  draftOutreach(db, a, { subject: 'Application: Backend', body: 'b' });
  claimOutreach(db, a);
  confirmOutreach(db, a, { status: 'sent', provider_ref: '<id@x>' });
  const later = Date.now() + 8 * 86_400_000;
  const [f] = createDueFollowups(db, 7, later);
  assert.ok(f);
  assert.deepEqual(createDueFollowups(db, 7, later), []);
  draftOutreach(db, f, { body: 'Bumping this once.' });
  assert.equal(db.prepare('SELECT parent_id FROM outreach WHERE id = ?').get(f).parent_id, a);
});
