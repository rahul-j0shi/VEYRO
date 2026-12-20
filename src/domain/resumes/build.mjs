// Build the resume variants once: markdown -> payload -> HTML (CV template) ->
// PDF (Chromium) -> ATS score, stored in resume_variants. Zero model tokens.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { now, sha256 } from '../../db/index.mjs';
import { PROFILE_DIR, EXPORTS_DIR } from '../../config/paths.mjs';
import { ENGINE_DIR, runEngine } from '../../libs/platform-engine/index.mjs';
import { variantToPayload } from './parse.mjs';
import { loadMe } from '../profile/index.mjs';

const VARIANTS_DIR = join(PROFILE_DIR, 'resume');
const WORK_DIR = join(PROFILE_DIR, 'output', 'variants'); // the engine only writes inside its data root

function templatePath() {
  const dir = join(PROFILE_DIR, 'data', 'templates');
  const own = existsSync(dir) && readdirSync(dir).find((f) => /^cv-template\..+\.html$/.test(f));
  return own ? join(dir, own) : join(ENGINE_DIR, 'templates', 'cv-template.html');
}

function engine(args, { json = false } = {}) {
  const r = runEngine(args);
  if (json) return r;
  if (r.status !== 0) throw new Error(`${args[0]} failed:\n${r.err || r.out}`);
  return r.out;
}

export function variantFiles() {
  if (!existsSync(VARIANTS_DIR)) return [];
  return readdirSync(VARIANTS_DIR).filter((f) => f.endsWith('.md')).map((f) => join(VARIANTS_DIR, f));
}

export function buildVariant(db, file) {
  const md = readFileSync(file, 'utf8');
  const { meta, payload } = variantToPayload(md);
  if (!meta.slug) throw new Error(`${file}: front matter needs a slug`);
  mkdirSync(WORK_DIR, { recursive: true });
  const base = join(WORK_DIR, meta.slug);
  writeFileSync(`${base}.json`, JSON.stringify(payload, null, 2));

  engine(['build-cv-html.mjs', `${base}.json`, `${base}.html`, templatePath()]);
  engine(['generate-pdf.mjs', `${base}.html`, `${base}.pdf`, '--max-pages=1']);

  const ats = engine(['verify-ats.mjs', `${base}.html`, '--json', '--keywords', (meta.keywords ?? []).slice(0, 25).join(',')], { json: true });
  let atsScore = null;
  let atsIssues = [];
  try {
    const parsed = JSON.parse(ats.out);
    atsScore = parsed.score ?? null;
    atsIssues = parsed.issues ?? [];
  } catch {
    // verify-ats prints JSON on stdout; anything else leaves the score empty
  }

  const html = readFileSync(`${base}.html`, 'utf8');
  const pdf = readFileSync(`${base}.pdf`);
  const t = now();
  if (meta.default) db.prepare('UPDATE resume_variants SET is_default = 0').run();
  db.prepare(`INSERT INTO resume_variants (slug, label, content_md, content_html, content_pdf, pdf_sha256, ats_score, keywords, match_json, is_default, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT (slug) DO UPDATE SET label = excluded.label, content_md = excluded.content_md, content_html = excluded.content_html,
        content_pdf = excluded.content_pdf, pdf_sha256 = excluded.pdf_sha256, ats_score = excluded.ats_score,
        keywords = excluded.keywords, match_json = excluded.match_json, is_default = excluded.is_default, updated_at = excluded.updated_at`).run(
    meta.slug, meta.label ?? meta.slug, md, html, pdf, sha256(pdf), atsScore, JSON.stringify(meta.keywords ?? []),
    JSON.stringify(matchMeta(meta, payload)), meta.default ? 1 : 0, t, t);
  return { slug: meta.slug, ats: atsScore, issues: atsIssues.length, pdfBytes: pdf.length };
}

// What the matcher reads: roles / industries from front matter; skills from front matter,
// else every item of the resume's skills section.
export function matchMeta(meta, payload) {
  const list = (v) => (Array.isArray(v) ? v.map(String) : v ? String(v).split(/,\s*/) : []);
  const fromBody = (payload?.skills ?? []).flatMap((s) => s.items ?? []);
  return { roles: list(meta.roles), skills: meta.skills ? list(meta.skills) : fromBody.map(String), industries: list(meta.industries) };
}

export function exportVariant(db, slug, dir = EXPORTS_DIR) {
  const v = db.prepare('SELECT slug, label, content_pdf FROM resume_variants WHERE slug = ?').get(slug);
  if (!v?.content_pdf) throw new Error(`no built variant "${slug}": run "veyro resume build"`);
  const name = String(loadMe().identity?.full_name ?? 'Resume').replace(/\s+/g, '-');
  mkdirSync(dir, { recursive: true });
  // A recruiter-readable file name: Rahul-Joshi-Resume-Data-AI.pdf
  const file = join(dir, `${name}-Resume-${v.label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}.pdf`);
  writeFileSync(file, v.content_pdf);
  return file;
}

// Boards keep one resume on the profile; record which variant is there.
export function markSynced(db, connector, slug, filename = null) {
  const v = db.prepare('SELECT id, pdf_sha256 FROM resume_variants WHERE slug = ?').get(slug);
  if (!v) throw new Error(`no built variant "${slug}"`);
  db.prepare(`INSERT INTO board_resume_sync (connector, resume_variant_id, synced_sha256, synced_at, filename_on_board) VALUES (?,?,?,?,?)
    ON CONFLICT (connector) DO UPDATE SET resume_variant_id = excluded.resume_variant_id, synced_sha256 = excluded.synced_sha256,
      synced_at = excluded.synced_at, filename_on_board = excluded.filename_on_board`).run(connector, v.id, v.pdf_sha256, now(), filename);
}

// Boards whose profile resume is missing or older than the variant it should carry.
export function staleBoards(db, connectors) {
  const rows = db.prepare(`SELECT s.connector, v.slug, s.synced_sha256 = v.pdf_sha256 AS current, s.synced_at
    FROM board_resume_sync s JOIN resume_variants v ON v.id = s.resume_variant_id`).all();
  const byId = new Map(rows.map((r) => [r.connector, r]));
  return connectors.map((id) => {
    const r = byId.get(id);
    return { connector: id, variant: r?.slug ?? null, status: !r ? 'never synced' : r.current ? 'current' : 'stale: variant changed' };
  });
}
