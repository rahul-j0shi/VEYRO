import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { buildMessage, credentials } from '../src/libs/platform-mail/index.mjs';

test('a cold email carries the resume PDF and builds as valid MIME', async () => {
  const msg = buildMessage({ from: 'me@example.com', fromName: 'Sam Example', to: 'team@acme.io', subject: 'Hi', text: 'Body → line',
    attachment: { filename: 'Sam-Resume.pdf', content: Buffer.from('%PDF-1.4') } });
  assert.equal(msg.attachments.length, 1);
  assert.equal(msg.attachments[0].contentType, 'application/pdf');
  const info = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(msg);
  const raw = info.message.toString();
  assert.match(raw, /filename=Sam-Resume\.pdf/);
  assert.match(raw, /To: team@acme\.io/);
});

test('a follow-up threads under the original', () => {
  const msg = buildMessage({ from: 'me@example.com', to: 'team@acme.io', subject: 'Re: Hi', text: 'x', inReplyTo: '<abc@mail>' });
  assert.equal(msg.inReplyTo, '<abc@mail>');
  assert.deepEqual(msg.references, ['<abc@mail>']);
  assert.equal(msg.attachments.length, 0);
});

test('no credentials, no send', () => {
  assert.throws(() => credentials({}), /GMAIL_USER and GMAIL_APP_PASSWORD/);
  assert.deepEqual(credentials({ GMAIL_USER: 'a@b.c', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' }), { user: 'a@b.c', pass: 'abcdefghijklmnop' });
});
