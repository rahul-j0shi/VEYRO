// The engine (src/engine): every module loads, the self-tests pass, it reads the same profile
// folder as VEYRO, and every engine path named in a skill, playbook or doc exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ENGINE_DIR, REPO_ROOT } from '../src/config/paths.mjs';
import { runEngine } from '../src/libs/platform-engine/index.mjs';
import { variantToPayload } from '../src/domain/resumes/parse.mjs';
import { parseMeta } from '../src/engine/lib/template-manifest.mjs';
import { normalizeCompanyName } from '../src/engine/lib/company-match.mjs';

const run = promisify(execFile);
const engine = (...p) => join(ENGINE_DIR, ...p);

test('every relative import in the engine points at a file that exists', () => {
  const missing = [];
  for (const file of globSync('**/*.mjs', { cwd: ENGINE_DIR })) {
    const src = readFileSync(engine(file), 'utf8');
    for (const [, spec] of src.matchAll(/^(?:import|export)\b[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      if (!existsSync(resolve(dirname(engine(file)), spec))) missing.push(`${file} -> ${spec}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every provider loads, with a unique id and a fetch', async () => {
  const ids = new Map();
  for (const file of globSync('providers/*.mjs', { cwd: ENGINE_DIR })) {
    if (/providers[\\/]_/.test(file)) continue;
    const { default: p } = await import(pathToFileURL(engine(file)).href);
    assert.equal(typeof p?.fetch, 'function', `${file} has no fetch`);
    assert.ok(p.id && !ids.has(p.id), `${file}: id "${p.id}" is missing or already used by ${ids.get(p.id)}`);
    ids.set(p.id, file);
  }
  assert.ok(ids.size > 10);
});

for (const s of ['verify-ats', 'verify-cv-facts', 'jd-skill-gap', 'keyword-match', 'validate-portals', 'company-funded', 'sponsor-check']) {
  test(`${s} --self-test`, { concurrency: true }, () => run(process.execPath, [engine(`${s}.mjs`), '--self-test'], { cwd: ENGINE_DIR }));
}

test('the engine reads the profile folder VEYRO uses, also from a relative VEYRO_PROFILE', () => {
  const code = `import(${JSON.stringify(pathToFileURL(engine('path-resolver.mjs')).href)}).then((m) => console.log(m.getDataRoot()))`;
  const out = execFileSync(process.execPath, ['-e', code], { cwd: REPO_ROOT, env: { ...process.env, VEYRO_PROFILE: 'profile.example' }, encoding: 'utf8' });
  assert.equal(out.trim(), join(REPO_ROOT, 'profile.example'));
});

test('runEngine works from the engine folder and passes an absolute profile folder', () => {
  const r = runEngine(['--input-type=module', '-e', 'console.log(JSON.stringify([process.cwd(), process.env.VEYRO_PROFILE]))']);
  const [cwd, profile] = JSON.parse(r.out);
  assert.equal(cwd, ENGINE_DIR);
  assert.equal(profile, resolve(profile));
});

// A throwaway profile folder: a CV, facts to refuse, and a template with any "<name>-template" marker.
function tempProfile() {
  const dir = mkdtempSync(join(tmpdir(), 'veyro-engine-'));
  mkdirSync(join(dir, 'config'));
  mkdirSync(join(dir, 'output'));
  const { payload } = variantToPayload(readFileSync(join(REPO_ROOT, 'profile.example', 'resume', 'example.md'), 'utf8'));
  writeFileSync(join(dir, 'cv.md'), JSON.stringify(payload));
  writeFileSync(join(dir, 'config', 'cv-facts.json'), JSON.stringify({ forbidden_phrases: ['Invented Award'] }));
  writeFileSync(join(dir, 'output', 'cv.json'), JSON.stringify(payload));
  return dir;
}
const inProfile = (dir, script, ...args) => spawnSync(process.execPath, [engine(script), ...args], { cwd: ENGINE_DIR, env: { ...process.env, VEYRO_PROFILE: dir }, encoding: 'utf8' });

test('a resume variant renders to HTML that the ATS check can read', () => {
  const dir = tempProfile();
  try {
    const html = join(dir, 'output', 'cv.html');
    const built = inProfile(dir, 'build-cv-html.mjs', join(dir, 'output', 'cv.json'), html, engine('templates', 'cv-template.html'));
    assert.equal(built.status, 0, built.stderr);
    assert.match(readFileSync(html, 'utf8'), /Your Name/);
    const ats = JSON.parse(inProfile(dir, 'verify-ats.mjs', html, '--json', '--keywords', 'Python,Go').stdout);
    assert.ok(ats.score >= 80, `ATS score ${ats.score}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a PDF is refused when the text holds a phrase the profile says never to claim', () => {
  const dir = tempProfile();
  try {
    const html = join(dir, 'output', 'cv.html');
    writeFileSync(html, '<html><body><h1>Your Name</h1><p>Winner of the Invented Award</p></body></html>');
    const r = inProfile(dir, 'generate-pdf.mjs', html, join(dir, 'output', 'cv.pdf'));
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /forbidden phrases found: Invented Award/i);
    assert.equal(existsSync(join(dir, 'output', 'cv.pdf')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a template manifest is read whatever name its marker starts with', () => {
  const dir = tempProfile();
  try {
    for (const name of ['veyro', 'my-own']) {
      writeFileSync(join(dir, 't.html'), `<!-- ${name}-template\nname: Mine\nsections: experience\n-->`);
      assert.deepEqual(parseMeta(join(dir, 't.html')), { name: 'Mine', sections: 'experience' });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('company names compare without legal suffixes', () => {
  assert.equal(normalizeCompanyName('Acme Technologies Inc.'), normalizeCompanyName('ACME Technologies'));
  assert.notEqual(normalizeCompanyName('Acme Robotics'), normalizeCompanyName('Acme Foods'));
});

test('engine scripts and reference files named in skills, playbooks and docs exist', () => {
  const files = globSync(['.claude/skills/**/*.md', 'connectors/**/*.md', 'docs/*.md', 'CLAUDE.md', 'README.md', 'CONTRIBUTING.md'], { cwd: REPO_ROOT });
  const missing = [];
  for (const f of files) {
    const text = readFileSync(join(REPO_ROOT, f), 'utf8');
    for (const [, p] of text.matchAll(/\b(src\/engine\/[\w./-]+\.(?:mjs|js|txt))/g)) if (!existsSync(join(REPO_ROOT, p))) missing.push(`${f} -> ${p}`);
    for (const [, p] of text.matchAll(/\]\((references\/[\w-]+\.md)\)/g)) if (!existsSync(join(REPO_ROOT, dirname(f), p))) missing.push(`${f} -> ${p}`);
  }
  assert.deepEqual(missing, []);
});
