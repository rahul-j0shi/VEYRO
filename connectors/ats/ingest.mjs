// Parse career-ops scan outputs (pipeline.md, pipeline-dropped.md, scan-history.tsv)
// into veyro.db. Used by the ats connector after each scan, and by the importer.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upsertListing } from '../../src/db/index.mjs';
import { regionOf, parseYearsRange } from '../../src/utils/listing.mjs';

export const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8').replace(/\r/g, '') : '');
export const jdHash = (url) => createHash('sha1').update(url).digest('hex').slice(0, 16);

export const TRIAGE_STATUS = { PASS: 'fit', MARGINAL: 'maybe', MAYBE: 'maybe', FAIL: 'skip', SKIP: 'skip' };

export function regionFromPre(pre, location) {
  if (/\(India|, India\)/.test(pre)) return 'india';
  if (/remote limited/.test(pre)) return 'abroad';
  if (/remote/.test(pre)) return 'remote';
  if (/abroad|relocation/.test(pre)) return 'abroad';
  return regionOf(location);
}

// "- [ ] url | company | title | location | [salary] | posted: x | yrs: y | pre: ... | triage: ..."
export function parsePipelineLine(line) {
  const m = line.match(/^- \[[ x!]\] (\S+)(.*)$/);
  if (!m) return null;
  const parts = m[2].split(' | ').map((s) => s.trim()).filter(Boolean);
  const out = { url: m[1], company: parts[0] ?? null, title: parts[1] ?? null, location: parts[2] ?? null, fields: {} };
  for (const p of parts.slice(3)) {
    const kv = p.match(/^(posted|yrs|pre|triage|dropped):\s*(.*)$/);
    if (kv) out.fields[kv[1]] = kv[2];
    else if (!out.salary) out.salary = p;
  }
  return out;
}

export function parseVerdict(text) {
  const m = String(text ?? '').match(/^([A-Z]+)\s*([\d.]+)?\s*(?:\((.*)\))?/);
  return m ? { verdict: m[1], score: m[2] ? Number(m[2]) : null, reason: m[3] ?? null } : null;
}


export function addScreening(db, listingId, s) {
  const exists = db.prepare(`SELECT 1 FROM screenings WHERE listing_id = ? AND stage = ? AND verdict = ? AND created_at = ?`)
    .get(listingId, s.stage, s.verdict, s.created_at);
  if (exists) return;
  db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, score, reason, model, created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(listingId, s.stage, s.verdict, s.score ?? null, s.reason ?? null, s.model ?? null, s.created_at);
}

export const listingIdByUrl = (db, url) => db.prepare('SELECT id FROM listings WHERE url = ?').get(url)?.id;

// route: url -> connector id (src/connectors/registry.mjs urlRouter)
export function importPipeline(db, root, runId, stats, route) {
  if (typeof route !== 'function') throw new Error('importPipeline needs a url router');
  const jdDir = join(root, 'data', 'triage', 'jd');
  for (const [file, dropped] of [['pipeline.md', false], ['pipeline-dropped.md', true]]) {
    for (const line of read(join(root, 'data', file)).split('\n')) {
      const p = parsePipelineLine(line);
      if (!p) continue;
      const tri = parseVerdict(p.fields.triage);
      const jdFile = join(jdDir, `${jdHash(p.url)}.md`);
      const { id, isNew } = upsertListing(db, {
        connector: route(p.url),
        url: p.url,
        company_name: p.company,
        title: p.title,
        location: p.location,
        region: regionFromPre(p.fields.pre ?? '', p.location),
        salary_text: p.salary ?? null,
        min_years: parseYearsRange(p.fields.yrs).min,
        max_years: parseYearsRange(p.fields.yrs).max,
        posted_at: p.fields.posted ?? null,
        jd_text: existsSync(jdFile) ? readFileSync(jdFile, 'utf8') : null,
        status: dropped ? 'skip' : (TRIAGE_STATUS[tri?.verdict] ?? 'new'),
        fit_score: tri?.score ?? null,
        fit_reason: tri?.reason ?? null,
        skip_reason: dropped ? `prefilter: ${p.fields.dropped}` : null,
      }, runId);
      stats.pipeline++;
      if (isNew) stats.newListings++;
      if (p.fields.pre) {
        const pre = p.fields.pre.match(/^(\w+)\s*(?:\((.*)\))?/);
        addScreening(db, id, { stage: 'prefilter', verdict: pre[1], reason: pre[2] ?? null, created_at: '2026-12-06T00:00:00.000Z' });
      }
      if (dropped) addScreening(db, id, { stage: 'prefilter', verdict: 'DROP', reason: p.fields.dropped, created_at: '2026-12-06T00:00:00.000Z' });
    }
  }
}

export function importScanHistory(db, root, runId, stats, route) {
  if (typeof route !== 'function') throw new Error('importScanHistory needs a url router');
  const lines = read(join(root, 'data', 'scan-history.tsv')).split('\n');
  const hdr = lines.shift()?.split('\t') ?? [];
  const col = Object.fromEntries(hdr.map((h, i) => [h, i]));
  const STATUS = { added: 'seen', skipped_title: 'skip', skipped_age: 'skip', skipped_expired: 'stale' };
  const REASON = { skipped_title: 'scan: title filter', skipped_age: 'scan: too old', skipped_expired: 'scan: expired' };
  for (const line of lines) {
    if (!line) continue;
    const f = line.split('\t');
    const url = f[col.url];
    if (!url) continue;
    const st = f[col.status];
    const { isNew } = upsertListing(db, {
      connector: route(url),
      url,
      company_name: f[col.company] || null,
      title: f[col.title] || null,
      location: f[col.location] || null,
      region: regionOf(f[col.location]),
      employment_type: f[col.employment_type] || null,
      work_mode: f[col.work_mode] || null,
      posted_at: f[col.posted_at] || null,
      fingerprint: f[col.fingerprint] || null,
      status: STATUS[st] ?? 'seen',
      skip_reason: REASON[st] ?? null,
      first_seen_at: f[col.first_seen] ? `${f[col.first_seen]}T00:00:00.000Z` : undefined,
      extra: { portal: f[col.portal] || null },
    }, runId);
    stats.scanHistory++;
    if (isNew) stats.newListings++;
  }
}
