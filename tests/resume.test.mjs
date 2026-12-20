import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { variantToPayload } from '../src/domain/resumes/parse.mjs';
import { pickVariant } from '../src/domain/resumes/pick.mjs';
import { REPO_ROOT } from '../src/config/paths.mjs';

const example = readFileSync(join(REPO_ROOT, 'profile.example', 'resume', 'example.md'), 'utf8');

test('variant markdown becomes a complete payload', () => {
  const { meta, payload } = variantToPayload(example);
  assert.equal(meta.slug, 'example');
  assert.equal(payload.candidate.name, 'Your Name');
  assert.deepEqual(payload.candidate.linkedin, { url: 'https://linkedin.com/in/your-handle', display: 'linkedin.com/in/your-handle' });
  assert.equal(payload.candidate.title, 'Software Engineer | Backend');
  assert.match(payload.summary, /^Software engineer/);
  assert.equal(payload.experience.length, 1);
  assert.deepEqual(
    { company: payload.experience[0].company, location: payload.experience[0].location, role: payload.experience[0].role, dates: payload.experience[0].dates },
    { company: 'Current Co', location: 'City, India', role: 'Software Engineer', dates: 'Jan 2024 - Present' },
  );
  assert.equal(payload.experience[0].bullets.length, 2);
  assert.deepEqual(payload.projects[0], {
    name: 'Side Project', url: 'https://example.com', badge: 'Live Product', tech: 'Go, PostgreSQL',
    description: 'A short description of what it does.', bullets: [],
  });
  assert.deepEqual(payload.education[0], { title: 'Bachelor of Technology (B.Tech)', org: 'Some University, City', year: '2020 - 2024' });
  assert.deepEqual(payload.skills[0], { category: 'Languages', items: ['Python', 'Go'] });
});

test('picker follows the JD, default breaks ties', () => {
  const variants = [
    { slug: 'data-ai', keywords: ['data engineer', 'airflow', 'llm', 'rag'], is_default: 1 },
    { slug: 'backend', keywords: ['backend', 'kafka', 'microservice', 'golang'], is_default: 0 },
  ];
  assert.equal(pickVariant('Backend Engineer: Kafka, microservices, Golang', variants).slug, 'backend');
  assert.equal(pickVariant('Data Engineer with Airflow and some LLM/RAG work', variants).slug, 'data-ai');
  assert.equal(pickVariant('Office manager', variants).slug, 'data-ai');
  assert.throws(() => pickVariant('x', []), /resume build/);
});

test('picker matches keywords at word starts, not inside words', () => {
  const v = [{ slug: 'a', keywords: ['go'], is_default: 0 }, { slug: 'b', keywords: ['rag'], is_default: 1 }];
  assert.equal(pickVariant('We are a good team with leverage', v).slug, 'b');
});
