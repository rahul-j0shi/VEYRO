import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.mjs';
import { savePreset, listPresets, runPreset, deletePreset } from '../src/domain/presets/index.mjs';

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));

test('a preset saves run settings, without one run\'s own state, and starts them', () => {
  const db = freshDb();
  savePreset(db, { name: 'Morning sweep', pipeline: 'apply', params: { boards: ['naukri'], cap: 5, dryRun: true, resume: 'sess', sites: ['x'] } });
  const [p] = listPresets(db);
  assert.equal(p.name, 'Morning sweep');
  assert.deepEqual(p.params, { boards: ['naukri'], cap: 5, dryRun: true });
  let started = null;
  const r = runPreset(db, 'Morning sweep', (_db, pipeline, params) => { started = { pipeline, params }; return { run: 9 }; });
  assert.deepEqual(started, { pipeline: 'apply', params: { boards: ['naukri'], cap: 5, dryRun: true } });
  assert.equal(r.run, 9);
  // saving the same name updates it
  savePreset(db, { name: 'Morning sweep', pipeline: 'apply', params: { boards: ['linkedin'], cap: 3, dryRun: true } });
  assert.deepEqual(listPresets(db).map((x) => x.params.boards), [['linkedin']]);
  assert.throws(() => savePreset(db, { name: '', pipeline: 'apply' }), /short name/);
  assert.throws(() => savePreset(db, { name: 'x', pipeline: 'nope' }), /unknown run type/);
  assert.equal(deletePreset(db, 'Morning sweep').deleted, 1);
});
