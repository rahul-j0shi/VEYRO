import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEmails, decodeCfEmail, classify, baseDomain } from '../pipelines/contacts.mjs';

test('finds mailto, plain and Cloudflare-protected addresses, drops junk', () => {
  const enc = (s, k = 0x42) => k.toString(16).padStart(2, '0') + [...s].map((ch) => (ch.charCodeAt(0) ^ k).toString(16).padStart(2, '0')).join('');
  assert.equal(decodeCfEmail(enc('jobs@acme.io')), 'jobs@acme.io');
  const html = `<a href="mailto:hello@acme.io">Say hi</a> write to team@acme.io.
    <span class="__cf_email__" data-cfemail="${enc('founders@acme.io')}">[email protected]</span>
    <img src="logo@2x.png"> noreply@acme.io john.doe@example.com`;
  const got = [...extractEmails(html).keys()].sort();
  assert.deepEqual(got, ['founders@acme.io', 'hello@acme.io', 'team@acme.io']);
});

test('generic vs person, and off-domain addresses are excluded', () => {
  assert.equal(baseDomain('https://www.beparallel.com/?utm=x'), 'beparallel.com');
  assert.deepEqual(classify('contact@beparallel.com', 'beparallel.com'), { kind: 'generic', status: 'found', note: null });
  assert.equal(classify('chris@beparallel.com', 'beparallel.com').kind, 'person');
  assert.equal(classify('chris.rydahl@gmail.com', 'beparallel.com').status, 'excluded');
});
