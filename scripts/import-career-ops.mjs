// One-time import of a career-ops data folder into veyro.db. Re-running is safe:
// listings dedupe on URL, documents on content hash, screenings on their key.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { openDb, upsertListing, putDocument, startRun, finishRun, tx, now } from '../core/db.mjs';
import { regionOf, connectorForUrl, parseMinYears } from '../core/listing-utils.mjs';
import { PROFILE_DIR } from '../core/paths.mjs';
import { ingestYc } from '../connectors/yc/ingest.mjs';

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8').replace(/\r/g, '') : '');
const jdHash = (url) => createHash('sha1').update(url).digest('hex').slice(0, 16);

const TRIAGE_STATUS = { PASS: 'fit', MARGINAL: 'maybe', MAYBE: 'maybe', FAIL: 'skip', SKIP: 'skip' };

function regionFromPre(pre, location) {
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

function parseVerdict(text) {
  const m = String(text ?? '').match(/^([A-Z]+)\s*([\d.]+)?\s*(?:\((.*)\))?/);
  return m ? { verdict: m[1], score: m[2] ? Number(m[2]) : null, reason: m[3] ?? null } : null;
}

function dumpXlsx(file, sheets, columns) {
  const py = `
import json, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1], read_only=True)
want, cols, out = json.loads(sys.argv[2]), json.loads(sys.argv[3]), []
for ws in wb.worksheets:
    if want and ws.title not in want: continue
    rows = ws.iter_rows(values_only=True)
    hdr = list(next(rows, []) or [])
    idx = {c: hdr.index(c) for c in cols if c in hdr}
    for r in rows:
        out.append({"sheet": ws.title, **{c: (None if r[i] is None else str(r[i])) for c, i in idx.items()}})
json.dump(out, sys.stdout)`;
  const r = spawnSync('python3', ['-c', py, file, JSON.stringify(sheets), JSON.stringify(columns)], { maxBuffer: 512 * 1024 * 1024, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`reading ${file}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function addScreening(db, listingId, s) {
  const exists = db.prepare(`SELECT 1 FROM screenings WHERE listing_id = ? AND stage = ? AND verdict = ? AND created_at = ?`)
    .get(listingId, s.stage, s.verdict, s.created_at);
  if (exists) return;
  db.prepare(`INSERT INTO screenings (listing_id, stage, verdict, score, reason, model, created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(listingId, s.stage, s.verdict, s.score ?? null, s.reason ?? null, s.model ?? null, s.created_at);
}

const listingIdByUrl = (db, url) => db.prepare('SELECT id FROM listings WHERE url = ?').get(url)?.id;

function importPipeline(db, root, runId, stats) {
  const jdDir = join(root, 'data', 'triage', 'jd');
  for (const [file, dropped] of [['pipeline.md', false], ['pipeline-dropped.md', true]]) {
    for (const line of read(join(root, 'data', file)).split('\n')) {
      const p = parsePipelineLine(line);
      if (!p) continue;
      const tri = parseVerdict(p.fields.triage);
      const jdFile = join(jdDir, `${jdHash(p.url)}.md`);
      const { id, isNew } = upsertListing(db, {
        connector: connectorForUrl(p.url),
        url: p.url,
        company_name: p.company,
        title: p.title,
        location: p.location,
        region: regionFromPre(p.fields.pre ?? '', p.location),
        salary_text: p.salary ?? null,
        min_years: parseMinYears(p.fields.yrs === 'unread' ? null : p.fields.yrs),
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

function importTriage(db, root, stats) {
  const rows = read(join(root, 'data', 'triage', 'results.tsv')).split('\n').slice(1).filter(Boolean);
  for (const row of rows) {
    const [url, verdict, score, company, role, reason, model, at] = row.split('\t');
    let id = listingIdByUrl(db, url);
    if (!id) id = upsertListing(db, { connector: connectorForUrl(url), url, company_name: company || null, title: role || null }).id;
    addScreening(db, id, {
      stage: 'triage', verdict, score: score ? Number(score) : null, reason: reason || null,
      model: model && model !== '-' ? model : null,
      created_at: at ? new Date(`${at.replace(' ', 'T')}+05:30`).toISOString() : now(),
    });
    const status = TRIAGE_STATUS[verdict];
    if (status) {
      db.prepare(`UPDATE listings SET status = ?, fit_score = COALESCE(?, fit_score), fit_reason = COALESCE(?, fit_reason)
        WHERE id = ? AND status NOT IN ('applied')`).run(status, score ? Number(score) : null, reason || null, id);
    }
    stats.triage++;
  }
}

function importYcVerdicts(db, root, stats) {
  const file = join(root, 'data', 'yc', 'yc_master.xlsx');
  if (!existsSync(file)) return;
  for (const r of dumpXlsx(file, ['Jobs'], ['Verdict', 'Why', 'Fit score', 'Job URL'])) {
    const id = r['Job URL'] && listingIdByUrl(db, r['Job URL']);
    if (!id || !r.Verdict) continue;
    addScreening(db, id, { stage: 'prefilter', verdict: r.Verdict, reason: r.Why, created_at: '2026-12-06T00:00:00.000Z' });
    if (r.Verdict === 'DROP') {
      db.prepare(`UPDATE listings SET status = 'skip', skip_reason = COALESCE(skip_reason, ?) WHERE id = ? AND status IN ('new','seen')`)
        .run(`prefilter: ${r.Why ?? 'DROP'}`, id);
    }
    stats.ycVerdicts++;
  }
}

function importMustApply(db, root, stats) {
  const file = join(root, 'data', 'must-apply.xlsx');
  if (!existsSync(file)) return;
  const priority = { 'Must Apply': 'must_apply', Maybe: 'maybe', 'Second look': 'second_look', Unread: 'unread' };
  const region = { India: 'india', Remote: 'remote', Abroad: 'abroad' };
  for (const r of dumpXlsx(file, [], ['Apply / job URL', 'Where'])) {
    const url = r['Apply / job URL'];
    const id = url && listingIdByUrl(db, url);
    if (!id) continue;
    // The sheet's Where column came from triage, so it beats the location regex.
    db.prepare('UPDATE listings SET priority = ?, region = COALESCE(?, region) WHERE id = ?')
      .run(priority[r.sheet] ?? null, region[r.Where] ?? null, id);
    stats.priorities++;
  }
}

function importScanHistory(db, root, runId, stats) {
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
      connector: `ats-${(f[col.portal] || 'scan').replace(/-api$/, '')}`.slice(0, 40),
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
    }, runId);
    stats.scanHistory++;
    if (isNew) stats.newListings++;
  }
}

const STATUS_MAP = new Set(['Evaluated', 'Speculative', 'Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded', 'SKIP']);

function importTracker(db, root, stats) {
  const reportsDir = join(root, 'reports');
  const outputDir = join(root, 'output');
  const reports = existsSync(reportsDir) ? readdirSync(reportsDir).filter((f) => /^\d{3}-.*\.md$/.test(f) && !f.includes('RESERVED')) : [];
  const outputs = existsSync(outputDir) ? readdirSync(outputDir) : [];

  for (const line of read(join(root, 'data', 'applications.md')).split('\n')) {
    const cells = line.split('|').map((s) => s.trim());
    if (cells.length < 10 || !/^\d+$/.test(cells[1])) continue;
    const [, num, date, company, role, score, status, , , notes] = cells;
    const n = Number(num);
    const pad = String(n).padStart(3, '0');
    const reportFile = reports.find((f) => f.startsWith(`${pad}-`));
    const reportText = reportFile ? readFileSync(join(reportsDir, reportFile), 'utf8') : null;
    const url = reportText?.match(/^\*\*URL:\*\*\s*(\S+)/m)?.[1] ?? null;
    let listingId = url ? listingIdByUrl(db, url) : null;
    if (url && !listingId) listingId = upsertListing(db, { connector: connectorForUrl(url), url, company_name: company, title: role }).id;
    const location = notes.match(/Location:\s*(.+)$/)?.[1] ?? null;

    let appId = db.prepare('SELECT id FROM applications WHERE legacy_number = ?').get(n)?.id;
    if (!appId) {
      const t = now();
      appId = Number(db.prepare(`INSERT INTO applications (listing_id, company_name, role, connector, channel, status, score,
          location, notes, legacy_number, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        listingId, company, role, url ? connectorForUrl(url) : null, 'manual',
        STATUS_MAP.has(status) ? status : 'Evaluated', Number.parseFloat(score) || null, location, notes, n,
        `${date}T00:00:00.000Z`, t).lastInsertRowid);
      db.prepare('INSERT INTO application_events (application_id, status, note, at) VALUES (?,?,?,?)')
        .run(appId, status, 'imported from career-ops', `${date}T00:00:00.000Z`);
      stats.applications++;
    }
    if (reportText) {
      putDocument(db, { kind: 'report', title: reportFile, mime: 'text/markdown', content: reportText,
        source_path: `reports/${reportFile}`, listing_id: listingId, application_id: appId });
      stats.documents++;
    }
    for (const f of outputs.filter((o) => o.startsWith(`${pad}-`))) {
      const pdf = f.endsWith('.pdf');
      putDocument(db, { kind: pdf ? 'cv_pdf' : 'cv_html', title: f, mime: pdf ? 'application/pdf' : 'text/html',
        content: pdf ? readFileSync(join(outputDir, f)) : readFileSync(join(outputDir, f), 'utf8'),
        source_path: `output/${f}`, listing_id: listingId, application_id: appId });
      stats.documents++;
    }
  }
}

function importJdsAndProfile(db, root, stats) {
  const jds = join(root, 'jds');
  if (existsSync(jds)) {
    for (const f of readdirSync(jds).filter((x) => x.endsWith('.md'))) {
      putDocument(db, { kind: 'jd', title: f, mime: 'text/markdown', content: readFileSync(join(jds, f), 'utf8'), source_path: `jds/${f}` });
      stats.documents++;
    }
  }
  // Snapshot of the profile as it was at import time.
  for (const f of ['cv.md', 'article-digest.md', 'me.yml', 'answer-bank.md', 'modes/_profile.md', 'modes/_brief.md', 'config/profile.yml', 'outreach/templates.md', 'outreach/cold-email-template.md']) {
    const p = join(PROFILE_DIR, f);
    if (!existsSync(p)) continue;
    putDocument(db, { kind: 'profile_snapshot', title: f, mime: f.endsWith('.yml') ? 'text/yaml' : 'text/markdown', content: readFileSync(p, 'utf8'), source_path: `profile/${f}` });
    stats.documents++;
  }
}

export async function importCareerOps(root = PROFILE_DIR) {
  const db = openDb();
  const runId = startRun(db, 'import', 'career-ops');
  const stats = { pipeline: 0, triage: 0, ycVerdicts: 0, priorities: 0, scanHistory: 0, applications: 0, documents: 0, newListings: 0 };
  const steps = [
    ['yc', () => Object.assign(stats, { yc: ingestYc(db, join(root, 'data', 'yc'), runId) })],
    ['pipeline', () => importPipeline(db, root, runId, stats)],
    ['triage', () => importTriage(db, root, stats)],
    ['yc verdicts', () => importYcVerdicts(db, root, stats)],
    ['must-apply', () => importMustApply(db, root, stats)],
    ['scan history', () => importScanHistory(db, root, runId, stats)],
    ['tracker', () => importTracker(db, root, stats)],
    ['jds + profile', () => importJdsAndProfile(db, root, stats)],
  ];
  try {
    for (const [name, fn] of steps) {
      const t0 = Date.now();
      tx(db, fn);
      console.log(`${name.padEnd(14)} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    finishRun(db, runId, 'ok', stats);
  } catch (err) {
    finishRun(db, runId, 'failed', { ...stats, error: String(err) });
    throw err;
  } finally {
    db.close();
  }
  console.log(JSON.stringify(stats, null, 2));
  return stats;
}

if (import.meta.url === `file://${process.argv[1]}`) await importCareerOps(process.argv[2]);
