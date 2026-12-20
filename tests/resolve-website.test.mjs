import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveWebsite } from '../src/pipelines/resolve-website.mjs';

test('a Workday board is left unresolved, never guessed from vendor chrome', async () => {
  assert.equal(await resolveWebsite('https://acme.wd1.myworkdayjobs.com/careers/job/x'), null);
});
