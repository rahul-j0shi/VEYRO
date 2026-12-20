import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchResume, matchResumeWithTiebreak, storedVariants } from '../src/domain/resumes/match.mjs';
import { matchMeta } from '../src/domain/resumes/build.mjs';
import { openDb } from '../src/db/index.mjs';

const variants = [
  { slug: 'data-ai', label: 'Data & AI', is_default: 1, keywords: ['data engineer', 'airflow', 'llm', 'rag'], roles: ['Data Engineer', 'AI Engineer'], skills: ['Python', 'SQL', 'Airflow', 'Spark*'], industries: ['analytics'] },
  { slug: 'backend', label: 'Backend', is_default: 0, keywords: ['backend', 'kafka', 'microservice*', 'golang'], roles: ['Backend Engineer'], skills: ['Go', 'Kafka', 'PostgreSQL', 'Redis'], industries: ['fintech', 'payments'] },
  { slug: 'platform', label: 'Platform', is_default: 0, keywords: ['kubernetes', 'terraform', 'platform'], roles: ['Platform Engineer', 'DevOps Engineer'], skills: ['Kubernetes', 'Terraform', 'Go'], industries: [] },
];

test('three or more variants: the best fit wins, with reasons and a breakdown', () => {
  const r = matchResume({ title: 'Senior Backend Engineer', jd: 'Requirements:\n- Go and Kafka in production\n- PostgreSQL\nNice to have: Redis' }, variants);
  assert.equal(r.slug, 'backend');
  assert.equal(r.method, 'algorithm');
  assert.ok(r.reasons.some((x) => /title matches "Backend Engineer"/.test(x)));
  assert.ok(r.reasons.some((x) => /covers .*kafka/.test(x)));
  assert.deepEqual(Object.keys(r.breakdown.backend), ['skills', 'keywords', 'role', 'company']);
  assert.equal(matchResume({ title: 'Platform Engineer', jd: 'You bring Kubernetes and Terraform experience.' }, variants).slug, 'platform');
  assert.equal(matchResume('Data Engineer with Airflow and some LLM/RAG work', variants).slug, 'data-ai');
});

test('required skills weigh more than nice-to-haves', () => {
  const jd = 'Requirements:\nPython, SQL and Airflow\nNice to have: Go, Kafka';
  const r = matchResume({ title: 'Engineer', jd }, variants);
  assert.equal(r.slug, 'data-ai');
  assert.ok(r.breakdown['data-ai'].skills > r.breakdown.backend.skills);
});

test('the company counts a little; nothing matching falls back to the default', () => {
  const r = matchResume({ title: 'Software Engineer', jd: 'Build services.', company: { industries: 'Fintech; Payments' } }, variants);
  assert.equal(r.slug, 'backend');
  const none = matchResume({ title: 'Office manager', jd: 'Run the office.' }, variants);
  assert.equal(none.slug, 'data-ai');
  assert.match(none.reasons[0], /default/);
  assert.throws(() => matchResume('x', []), /resume build/);
});

test('the tie-break asks only on a close call and only accepts one of the two', async () => {
  const close = { title: 'Engineer', jd: 'Go' }; // backend and platform both list Go
  const asked = [];
  const r = await matchResumeWithTiebreak(close, variants, { tiebreak: true, margin: 0.2, ask: async (p) => { asked.push(p); return 'RESUME: platform | infra-heavy team'; } });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /untrusted data/);
  assert.equal(r.method, 'ai-tiebreak');
  assert.equal(r.slug, 'platform');
  const bad = await matchResumeWithTiebreak(close, variants, { tiebreak: true, margin: 0.2, ask: async () => 'RESUME: data-ai' });
  assert.equal(bad.method, 'algorithm');
  const clear = await matchResumeWithTiebreak({ title: 'Backend Engineer', jd: 'Kafka Go PostgreSQL' }, variants, { tiebreak: true, margin: 0.05, ask: async () => { throw new Error('should not ask'); } });
  assert.equal(clear.slug, 'backend');
});

test('variants keep their match data in the database', () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'veyro-')), 't.db'));
  const meta = matchMeta({ roles: ['Backend Engineer'], industries: 'fintech, saas' }, { skills: [{ category: 'Languages', items: ['Go', 'Python'] }] });
  assert.deepEqual(meta, { roles: ['Backend Engineer'], skills: ['Go', 'Python'], industries: ['fintech', 'saas'] });
  db.prepare(`INSERT INTO resume_variants (slug, label, content_md, keywords, match_json, is_default, created_at, updated_at) VALUES ('b','Backend','x','["go"]',?,1,'t','t')`).run(JSON.stringify(meta));
  assert.deepEqual(storedVariants(db)[0], { slug: 'b', label: 'Backend', is_default: 1, keywords: ['go'], roles: ['Backend Engineer'], skills: ['Go', 'Python'], industries: ['fintech', 'saas'] });
});
