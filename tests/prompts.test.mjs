import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// profile writes go to a temp profile dir
const profile = mkdtempSync(join(tmpdir(), 'veyro-profile-'));
process.env.VEYRO_PROFILE = profile;
const ME = `# comment stays
identity:
  full_name: "Test Person"
  date_of_birth: ASK
location:
  postal_code: ASK            # asked once
  address_line_1: ASK
compensation:
  current_ctc_lpa: 7.5
work_authorization:
  needs_sponsorship_outside_india: true
skills:
  years_per_skill: ASK
experience:
  employment:
    current_co:
      company: "Acme"
      legal_name: ASK
education:
  degrees:
    class_12:
      score: ASK
`;

const { openDb } = await import('../src/db/index.mjs');
const { setMeValue, appendAnswerBank } = await import('../src/domain/profile/write.mjs');
const { ask, answerPrompt, waitingPrompts, logEvent, events, answerQuestion } = await import('../src/domain/inbox/index.mjs');
const { unknowns, loadMe } = await import('../src/domain/profile/index.mjs');

const freshDb = () => openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 'test.db'));
const reset = () => {
  writeFileSync(join(profile, 'me.yml'), ME);
  writeFileSync(join(profile, 'answer-bank.md'), '# Answer bank\n\n| Q | A |\n|---|---|\n');
};

test('setMeValue fills an ASK value and keeps comments and layout', () => {
  reset();
  setMeValue('location.postal_code', '201301');
  setMeValue('identity.date_of_birth', '2000-01-31');
  const text = readFileSync(join(profile, 'me.yml'), 'utf8');
  assert.match(text, /^# comment stays/);
  assert.match(text, /postal_code: 201301\s+# asked once/);
  assert.match(text, /date_of_birth: "2000-01-31"/);
  assert.deepEqual(unknowns(loadMe()), ['location.address_line_1', 'skills.years_per_skill', 'experience.employment.current_co.legal_name', 'education.degrees.class_12.score']);
});

test('booleans and numbers keep their YAML type', () => {
  reset();
  setMeValue('work_authorization.needs_sponsorship_outside_india', 'false');
  setMeValue('compensation.current_ctc_lpa', '8');
  const me = loadMe();
  assert.equal(me.work_authorization.needs_sponsorship_outside_india, false);
  assert.equal(me.compensation.current_ctc_lpa, 8);
});

test('a value the code calculates with has to be a number, and a yes/no field stays true or false', () => {
  reset();
  assert.throws(() => setMeValue('compensation.current_ctc_lpa', 'eight'), /compensation.current_ctc_lpa needs a number, not "eight"/);
  assert.throws(() => setMeValue('work_authorization.needs_sponsorship_outside_india', 'maybe'), /needs true or false, not "maybe"/);
  assert.equal(readFileSync(join(profile, 'me.yml'), 'utf8'), ME);
  setMeValue('work_authorization.needs_sponsorship_outside_india', 'No');
  assert.equal(loadMe().work_authorization.needs_sponsorship_outside_india, false);
});

test('nested profile fields (employment, degrees) are written in place', () => {
  reset();
  setMeValue('experience.employment.current_co.legal_name', 'Example Media Pvt Ltd');
  setMeValue('education.degrees.class_12.score', '88%');
  const me = loadMe();
  assert.equal(me.experience.employment.current_co.legal_name, 'Example Media Pvt Ltd');
  assert.equal(me.education.degrees.class_12.score, '88%');
  assert.equal(me.experience.employment.current_co.company, 'Acme');
});

test('setMeValue refuses unknown paths and leaves the file alone', () => {
  reset();
  assert.throws(() => setMeValue('identity.nope', 'x'), /no "identity.nope"/);
  assert.throws(() => setMeValue('location.date_of_birth', 'x'), /no "location.date_of_birth"/);
  assert.equal(readFileSync(join(profile, 'me.yml'), 'utf8'), ME);
});

test('answer bank rows are appended under one heading, pipes escaped', () => {
  reset();
  appendAnswerBank('Notice buyout?', 'Yes | negotiable');
  appendAnswerBank('Shift 1-10 PM?', 'Yes');
  const text = readFileSync(join(profile, 'answer-bank.md'), 'utf8');
  assert.equal(text.match(/## Added by VEYRO/g).length, 1);
  assert.match(text, /\| Notice buyout\? \| Yes \\\| negotiable \|/);
  assert.match(text, /\| Shift 1-10 PM\? \| Yes \|\n$/);
});

test('a question prompt saves its answer to me.yml; actions just close', () => {
  reset();
  const db = freshDb();
  const run = Number(db.prepare(`INSERT INTO runs (pipeline, started_at) VALUES ('apply', '2026-01-01')`).run().lastInsertRowid);
  const q = ask(db, { run, kind: 'question', text: 'Your PIN code?', save_to: 'me:location.postal_code' });
  const a = ask(db, { run, kind: 'action', text: 'Solve the CAPTCHA in the Naukri tab', connector: 'naukri' });
  assert.equal(waitingPrompts(db).length, 2);
  assert.throws(() => answerPrompt(db, q, {}), /give an answer/);
  answerPrompt(db, q, { answer: '201301' });
  answerPrompt(db, a, { status: 'done' });
  assert.equal(waitingPrompts(db).length, 0);
  assert.equal(loadMe().location.postal_code, 201301);
  assert.throws(() => answerPrompt(db, a, { status: 'done' }), /already done/);
  const log = events(db, run).map((e) => e.text);
  assert.ok(log.some((t) => t.startsWith('Waiting for you: Your PIN code?')));
  assert.ok(log.some((t) => t.startsWith('You answered')));
});

test('bad save targets are rejected up front', () => {
  const db = freshDb();
  assert.throws(() => ask(db, { text: 'x', save_to: '../etc/passwd' }), /save_to/);
});

test('answering an open question adds it to the answer bank', () => {
  reset();
  const db = freshDb();
  const id = Number(db.prepare(`INSERT INTO open_questions (question, created_at) VALUES ('Willing to work Saturdays?', '2026-01-01')`).run().lastInsertRowid);
  answerQuestion(db, id, 'Yes, occasionally');
  assert.match(readFileSync(join(profile, 'answer-bank.md'), 'utf8'), /Willing to work Saturdays\? \| Yes, occasionally/);
  assert.ok(db.prepare('SELECT answered_at FROM open_questions WHERE id = ?').get(id).answered_at);
});

test('run events come back in order after a cursor', () => {
  const db = freshDb();
  const run = Number(db.prepare(`INSERT INTO runs (pipeline, started_at) VALUES ('find', '2026-01-01')`).run().lastInsertRowid);
  const a = logEvent(db, run, 'progress', 'one');
  logEvent(db, run, 'bogus-level', 'two');
  const after = events(db, run, a);
  assert.deepEqual(after.map((e) => [e.level, e.text]), [['info', 'two']]);
});
