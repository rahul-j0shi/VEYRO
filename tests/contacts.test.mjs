import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEmails, decodeCfEmail, classify, baseDomain } from '../src/pipelines/contacts.mjs';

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
  assert.equal(baseDomain('https://www.acme.io/?utm=x'), 'acme.io');
  assert.deepEqual(classify('contact@acme.io', 'acme.io'), { kind: 'generic', status: 'found', note: null });
  assert.equal(classify('jane@acme.io', 'acme.io').kind, 'person');
  assert.equal(classify('someone@gmail.com', 'acme.io').status, 'excluded');
});

test('a mailto with an encoded subject keeps only the address', async () => {
  const { extractEmails } = await import('../src/pipelines/contacts.mjs');
  const found = extractEmails('<a href="mailto:jobs@acme.io%3Fsubject%3DFounding%20Engineer">apply</a>');
  assert.deepEqual([...found.keys()], ['jobs@acme.io']);
});
