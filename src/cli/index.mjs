#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { REPO_ROOT } from '../config/paths.mjs';
import { listOutreach, draftOutreach, claimOutreach, confirmOutreach, pendingOutreach, markReplied, createDueFollowups } from '../domain/outreach/index.mjs';
import { getConnector } from '../connectors/registry.mjs';
import { ask, answerPrompt, getPrompt, expirePrompt, logEvent, events, waitingPrompts, answerQuestion } from '../domain/inbox/index.mjs';
import { setMeValue } from '../domain/profile/write.mjs';
import { doctor as doctorChecks } from '../libs/platform-doctor/index.mjs';
import { logins, setLogin } from '../libs/platform-signin/index.mjs';
import { startUiRun, stopUiRun, reapDeadRuns } from '../pipelines/agent.mjs';
import { openDb, startRun, finishRun, putDocument } from '../db/index.mjs';
import { loadConnectors } from '../connectors/registry.mjs';
import { isAgentStep } from '../connectors/define.mjs';
import { loadMe, experience, unknowns, profilePath } from '../domain/profile/index.mjs';
import { check, recordApplication, recordOutreach, recordQuestion, recordListings, queue, setStatus } from '../domain/applications/tracker.mjs';
import { buildVariant, variantFiles, exportVariant, markSynced, staleBoards } from '../domain/resumes/build.mjs';
import { pickVariant } from '../domain/resumes/pick.mjs';
import * as screening from '../domain/screening/screen.mjs';
import { bandOf } from '../domain/screening/band.mjs';
import { normalizeCompany } from '../db/index.mjs';
import { boardPrefs, setBoardPref, floorFor } from '../domain/screening/prefs.mjs';
import { claim, confirm, pending, stop, go, backup, dailyBackup, startApplyRun, setSetting } from '../domain/applications/gates.mjs';
import { BUDGETS, CHANNELS, listBudgets, resolveBudget, setBudget, describeBudget } from '../domain/budgets/index.mjs';
import { BudgetError } from '../domain/outreach/index.mjs';

loadEnv({ path: join(REPO_ROOT, '.env'), quiet: true });

const [cmd, ...argv] = process.argv.slice(2);

// --flag value pairs -> object; bare words -> _
function flags(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) out[args[i].slice(2)] = args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[++i];
    else out._.push(args[i]);
  }
  return out;
}

// JSON payload from an argument, or from stdin when the argument is "-"
const payload = (arg) => JSON.parse(arg === '-' || arg === undefined ? readFileSync(0, 'utf8') : arg);
const print = (v) => console.log(JSON.stringify(v, null, 2));

function withDb(fn) {
  const db = openDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const commands = {
  init() {
    withDb(() => console.log('veyro.db ready'));
  },

  status() {
    withDb((db) => {
      for (const t of ['companies', 'people', 'listings', 'screenings', 'applications', 'outreach', 'documents', 'resume_variants', 'open_questions', 'runs']) {
        console.log(`${t.padEnd(16)} ${db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n}`);
      }
      const q = db.prepare(`SELECT COUNT(*) AS n FROM listings l WHERE status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent'))`).get().n;
      console.log(`\nfit, not applied ${q}`);
    });
    const me = loadMe();
    const x = experience(me);
    console.log(`profile          ${me.identity.full_name}, ${x.text} full-time (${x.decimal})`);
    const ask = unknowns(me);
    if (ask.length) console.log(`still ASK        ${ask.join(', ')}`);
  },

  // Everything a form needs, with today's computed values. Flows read this once per run.
  me() {
    const me = loadMe();
    const x = experience(me);
    const start = new Date(Date.now() + (me.notice?.contractual_days ?? 0) * 86_400_000);
    print({ ...me, computed: { experience: x, earliest_start: start.toISOString().slice(0, 10), today: new Date().toISOString().slice(0, 10) }, ask: unknowns(me) });
  },

  // veyro connectors [--json]
  async connectors() {
    if (flags(argv).json) {
      return print([...(await loadConnectors()).values()].map((c) => ({
        id: c.id, label: c.label, resumeMode: c.resumeMode, requiresLogin: c.requiresLogin, loginUrl: c.loginUrl, loginCheckUrl: c.loginCheckUrl,
        steps: Object.fromEntries(c.steps.map((s) => [s, isAgentStep(c[s]) ? c[s].actor : 'code'])),
      })));
    }
    for (const c of (await loadConnectors()).values()) {
      const steps = c.steps.map((s) => (isAgentStep(c[s]) ? `${s}:${c[s].actor}` : `${s}:code`)).join('  ');
      console.log(`${c.id.padEnd(12)} resume=${c.resumeMode.padEnd(15)} ${steps}`);
    }
  },

  // veyro check --company X --title Y [--url U] [--email E] [--person P]  -> exit 0 ok, 3 blocked
  check() {
    const f = flags(argv);
    const r = withDb((db) => check(db, f));
    print(r);
    if (!r.ok) process.exitCode = 3;
  },

  // veyro cold import <file.json>
  //   [{company_id, tier, fit, evidence, resume?: backend|data-ai|none, core:{role, hook, open, believe?, done, bring[], gap?, new_domain?, logistics}}]
  //   -> company_research, and one email_cold per published address, rendered for that reader
  //   (core/cold-email.mjs). Existing drafts are re-rendered; anything already sent is left alone.
  async cold() {
    const [action, file] = argv;
    if (action !== 'import' || !file) throw new Error('usage: veyro cold import <file.json>');
    const { renderCold } = await import('../domain/outreach/cold-email.mjs');
    const items = JSON.parse(readFileSync(file, 'utf8'));
    withDb((db) => {
      const out = [];
      for (const it of items) {
        const c = db.prepare('SELECT id, name, extra_json FROM companies WHERE id = ?').get(it.company_id);
        if (!c) { out.push({ company_id: it.company_id, error: 'no company' }); continue; }
        const founders = JSON.parse(c.extra_json || '{}').yc?.founders ?? [];
        const r = db.prepare('SELECT target_url FROM company_research WHERE company_id = ?').get(c.id);
        if (it.fit) db.prepare(`INSERT INTO company_research (company_id, fit_summary, evidence_json, researched_at) VALUES (?,?,?,?)
          ON CONFLICT (company_id) DO UPDATE SET fit_summary = excluded.fit_summary, evidence_json = excluded.evidence_json, researched_at = excluded.researched_at`)
          .run(c.id, `[${it.tier ?? ''}] ${it.fit}`.trim(), JSON.stringify(it.evidence ?? []), new Date().toISOString());
        if (!it.core) { out.push({ company: c.name, drafts: 0, note: 'research only' }); continue; }
        const addrs = db.prepare(`SELECT email, kind, person_name FROM company_contacts WHERE company_id = ? AND status = 'found'`).all(c.id);
        let made = 0, updated = 0;
        // resume: 'backend' | 'data-ai' | 'none' (portfolio only); default is the default variant
        const resume = it.resume === 'none' ? null : (it.resume ?? db.prepare('SELECT slug FROM resume_variants WHERE is_default = 1').get()?.slug);
        const variantId = resume ? db.prepare('SELECT id FROM resume_variants WHERE slug = ?').get(resume)?.id : null;
        if (resume && !variantId) throw new Error(`no resume variant "${resume}"`);
        for (const a of addrs) {
          const m = renderCold(it.core, c.name, a, founders, { attached: Boolean(variantId) });
          const prev = db.prepare(`SELECT id, status FROM outreach WHERE lower(target_address) = lower(?) AND kind = 'email_cold' ORDER BY id DESC LIMIT 1`).get(a.email);
          if (prev && prev.status !== 'drafted' && prev.status !== 'needs_you') continue;
          if (prev) {
            db.prepare('UPDATE outreach SET subject = ?, body_md = ?, target_name = ?, company_id = ?, resume_variant_id = ? WHERE id = ?').run(m.subject, m.body, m.target_name, c.id, variantId, prev.id);
            updated++;
            continue;
          }
          let id;
          try {
            id = recordOutreach(db, { kind: 'email_cold', target: a.email, name: m.target_name, company: c.name,
              url: r?.target_url ?? undefined, subject: m.subject, body: m.body, resume, status: 'drafted' });
          } catch (err) {
            if (!(err instanceof BudgetError)) throw err;
            out.push({ company: c.name, addresses: addrs.length, drafts: made, updated, stopped: err.message });
            return print(out);
          }
          db.prepare('UPDATE outreach SET company_id = ? WHERE id = ?').run(c.id, id);
          made++;
        }
        out.push({ company: c.name, addresses: addrs.length, drafts: made, updated });
      }
      print(out);
    });
  },

  // veyro dossier import <file.json>
  //   [{company_id, fit, evidence:[{jd_asks,rahul_did,source}], subject, body, resume, tier}] ->
  //   company_research updated, and one drafted email_cold per published address of the company.
  dossier() {
    const [action, file] = argv;
    if (action !== 'import' || !file) throw new Error('usage: veyro dossier import <file.json>');
    const items = JSON.parse(readFileSync(file, 'utf8'));
    withDb((db) => {
      const out = [];
      for (const it of items) {
        const c = db.prepare('SELECT id, name FROM companies WHERE id = ?').get(it.company_id);
        if (!c) { out.push({ company_id: it.company_id, error: 'no company' }); continue; }
        const r = db.prepare('SELECT target_url FROM company_research WHERE company_id = ?').get(c.id);
        db.prepare(`INSERT INTO company_research (company_id, fit_summary, evidence_json, researched_at) VALUES (?,?,?,?)
          ON CONFLICT (company_id) DO UPDATE SET fit_summary = excluded.fit_summary, evidence_json = excluded.evidence_json, researched_at = excluded.researched_at`)
          .run(c.id, `[${it.tier ?? ''}] ${it.fit ?? ''}`.trim(), JSON.stringify(it.evidence ?? []), new Date().toISOString());
        const addrs = db.prepare(`SELECT email, person_name FROM company_contacts WHERE company_id = ? AND status = 'found'`).all(c.id);
        let made = 0;
        for (const a of addrs) {
          const dup = db.prepare(`SELECT 1 FROM outreach WHERE lower(target_address) = lower(?) AND kind = 'email_cold' AND status IN ('needs_you','drafted','sending','sent')`).get(a.email);
          if (dup) continue;
          let id;
          try {
            id = recordOutreach(db, { kind: 'email_cold', target: a.email, name: a.person_name ?? `${c.name} (${a.email.split('@')[0]}@)`, company: c.name,
              url: r?.target_url ?? undefined, subject: it.subject, body: it.body, resume: it.resume, status: 'drafted' });
          } catch (err) {
            if (!(err instanceof BudgetError)) throw err;
            out.push({ company: c.name, addresses: addrs.length, drafts: made, stopped: err.message });
            return print(out);
          }
          db.prepare('UPDATE outreach SET company_id = ? WHERE id = ?').run(c.id, id);
          made++;
        }
        out.push({ company: c.name, addresses: addrs.length, drafts: made });
      }
      print(out);
    });
  },

  // veyro harvest <yc slug> [...]  (or --file slugs.txt)
  //   YC company + postings + JDs (pipelines/yc-harvest.mjs), then published emails (pipelines/contacts.mjs)
  async harvest() {
    const slugs = argv[0] === '--file' ? readFileSync(argv[1], 'utf8').split(/\s+/).filter(Boolean) : argv;
    if (!slugs.length) throw new Error('usage: veyro harvest <yc slug> [...] | harvest --file slugs.txt');
    const { harvestYc } = await import('../pipelines/yc-harvest.mjs');
    const { crawlCompany } = await import('../pipelines/contacts.mjs');
    const db = openDb();
    try {
      for (const slug of slugs) {
        const h = await harvestYc(db, slug);
        const c = h.id ? await crawlCompany(db, h.id, { log: () => {} }).catch((e) => ({ error: String(e) })) : null;
        console.log(JSON.stringify({ ...h, emails: c?.found ?? [], crawl_error: c?.error ?? null }));
      }
    } finally {
      db.close();
    }
  },

  // veyro contacts crawl <company id|name> [...] | contacts list <company id|name>
  //   crawl: published emails from the company website and its GitHub org (pipelines/contacts.mjs)
  async contacts() {
    const [action, ...rest] = argv;
    const { crawlCompany } = await import('../pipelines/contacts.mjs');
    const db = openDb();
    try {
      const resolve = (x) => /^\d+$/.test(x) ? Number(x)
        : db.prepare('SELECT id FROM companies WHERE normalized_name = ? OR lower(name) = lower(?) ORDER BY yc_batch IS NULL LIMIT 1').get(normalizeCompany(x), x)?.id;
      if (action === 'crawl' && rest.length) {
        const out = [];
        for (const x of rest) {
          const id = resolve(x);
          if (!id) { out.push({ company: x, error: 'not in companies' }); continue; }
          try {
            out.push(await crawlCompany(db, id));
          } catch (err) {
            out.push({ company: x, company_id: id, error: String(err.message ?? err) });
          }
        }
        return print(out);
      }
      if (action === 'list' && rest[0]) {
        return print(db.prepare('SELECT email, kind, person_name, person_title, source_kind, source_url, status, note FROM company_contacts WHERE company_id = ? ORDER BY status, kind').all(resolve(rest[0])));
      }
      throw new Error('usage: veyro contacts crawl <company id|name> [...] | contacts list <company id|name>');
    } finally {
      db.close();
    }
  },

  // veyro board get <board> | board set <board> min_lpa <n|''> | board set <board> apply_all <1|0>
  board() {
    const [action, board, key, value] = argv;
    if (action === 'get' && board) return print(withDb((db) => boardPrefs(db, loadMe(), board)));
    if (action === 'set' && board && key) {
      withDb((db) => setBoardPref(db, board, key, value ?? ''));
      return print(withDb((db) => boardPrefs(db, loadMe(), board)));
    }
    throw new Error("usage: veyro board get <board> | board set <board> min_lpa <n> | board set <board> apply_all <1|0>");
  },

  // veyro record application|outreach|question '<json>' | record listings '<json array>' (or - for stdin)
  record() {
    const [kind, json] = argv;
    if (kind === 'listings') {
      const band = bandOf(loadMe());
      const me = loadMe();
      return print(withDb((db) => recordListings(db, payload(json), band, process.env.VEYRO_RUN ? Number(process.env.VEYRO_RUN) : null, { floorFor: floorFor(db, me) })));
    }
    const fns = { application: recordApplication, outreach: recordOutreach, question: recordQuestion };
    if (!fns[kind]) throw new Error('usage: veyro record application|outreach|question|listings <json|->');
    print({ id: withDb((db) => fns[kind](db, payload(json))) });
  },

  // veyro run start apply [--cap N] [--cap-<board> N] [--dry-run]   (other pipelines: veyro run start <pipeline> [connector])
  // veyro run finish <id> <ok|partial|failed> [json]
  run() {
    const [action, a, b, c] = argv;
    withDb((db) => {
      if (action === 'start' && a === 'apply') {
        const f = flags(argv.slice(2));
        const caps = {};
        if (f.cap) caps.default = Number(f.cap);
        for (const [k, v] of Object.entries(f)) if (k.startsWith('cap-')) caps[k.slice(4)] = Number(v);
        const saved = dailyBackup(db);
        print({ run: startApplyRun(db, { caps, dryRun: Boolean(f['dry-run']) }), dry_run: Boolean(f['dry-run']), backup: saved, pending: pending(db) });
      } else if (action === 'start') print({ run: startRun(db, a, b ?? null) });
      else if (action === 'finish') finishRun(db, Number(a), b, c ? payload(c) : null);
      else if (action === 'pid') db.prepare(`UPDATE runs SET pid = ? WHERE id = ? AND status = 'running'`).run(Number(b), Number(a)); // a windowed run's own process, for Stop
      else throw new Error('usage: veyro run start <pipeline> [...] | veyro run finish <id> <status> [json] | veyro run pid <id> <pid>');
    });
  },

  // veyro claim '<json>'  -> reserve one submit; exit 3 = refused, 4 = wait (pacing)
  claim() {
    const r = withDb((db) => claim(db, payload(argv[0])));
    print(r);
    if (!r.ok) process.exitCode = r.retry_after_seconds ? 4 : 3;
  },

  // veyro confirm <application id> '<json>'  -> what actually happened after the click
  confirm() {
    print(withDb((db) => confirm(db, argv[0], payload(argv[1]))));
  },

  // claims that were never confirmed: verify each on the board first
  pending() {
    print(withDb((db) => pending(db)));
  },

  // veyro set-status <application id> <Responded|Interview|Offer|Rejected|...> [note]
  'set-status'() {
    print(withDb((db) => setStatus(db, argv[0], argv[1], argv[2] ?? null)));
  },

  // kill switch: veyro stop "<reason>" blocks every claim until veyro go
  stop() {
    withDb((db) => stop(db, argv.join(' ') || undefined));
    console.log('stopped: no claims will be granted until "veyro go"');
  },
  go() {
    withDb((db) => go(db));
    console.log('kill switch cleared');
  },

  // veyro budgets [--json]                                   every limit with its value and where it comes from
  // veyro budgets set <key> <value> [--board <id> | --channel email|linkedin_invite|linkedin_dm]
  //   value "off" = no limit, "" = back to veyro.config.yml / defaults.  Keys: veyro budgets keys
  async budgets() {
    const [action, key, value] = argv;
    const f = flags(argv);
    if (action === 'keys') return print(Object.fromEntries(Object.entries(BUDGETS).map(([k, d]) => [k, { scope: d.scope, default: d.default, label: d.label }])));
    if (action === 'set') {
      if (!key) throw new Error('usage: veyro budgets set <key> <value> [--board <id> | --channel <channel>]');
      const scope = f.board ?? f.channel ?? null;
      withDb((db) => setBudget(db, key, value === undefined || value?.startsWith?.('--') ? '' : value, scope));
      return console.log(withDb((db) => describeBudget(resolveBudget(db, key, BUDGETS[key].scope === 'board' && !scope ? '__all__' : scope))));
    }
    const boards = [...(await loadConnectors()).values()].filter((c) => c.steps.includes('apply')).map((c) => c.id);
    const rows = withDb((db) => listBudgets(db, { boards }));
    if (f.json) return print({ channels: CHANNELS, budgets: rows });
    for (const r of rows) console.log(`${r.key.padEnd(30)} ${String(r.scope).padEnd(16)} ${String(r.value ?? 'no limit').padEnd(12)} ${r.source}`);
  },

  // veyro set <key> <value>   raw setting; prefer "veyro budgets set" for limits
  set() {
    withDb((db) => setSetting(db, argv[0], argv[1]));
    console.log(`${argv[0]} = ${argv[1]}`);
  },

  // veyro resume build | list | export <slug> | pick (--url U | --listing ID | --jd-file F) | synced <board> <slug> | boards
  async resume() {
    const [action, ...rest] = argv;
    const f = flags(rest);
    if (action === 'build') {
      const files = variantFiles();
      if (!files.length) throw new Error('no variants in profile/resume/*.md');
      withDb((db) => files.forEach((file) => print(buildVariant(db, file))));
    } else if (action === 'list') {
      print(withDb((db) => db.prepare(`SELECT slug, label, ats_score, is_default, length(content_pdf) AS pdf_bytes, updated_at FROM resume_variants`).all()));
    } else if (action === 'export') {
      console.log(withDb((db) => exportVariant(db, rest[0] ?? db.prepare('SELECT slug FROM resume_variants WHERE is_default = 1').get()?.slug)));
    } else if (action === 'pick') {
      print(withDb((db) => {
        let jd = f['jd-file'] ? readFileSync(f['jd-file'], 'utf8') : null;
        if (!jd) {
          const l = f.listing ? db.prepare('SELECT title, jd_text FROM listings WHERE id = ?').get(Number(f.listing))
            : db.prepare('SELECT title, jd_text FROM listings WHERE url = ?').get(f.url);
          if (!l) throw new Error('listing not found');
          jd = `${l.title ?? ''}\n${l.jd_text ?? ''}`;
        }
        const variants = db.prepare('SELECT slug, keywords, is_default FROM resume_variants').all().map((v) => ({ ...v, keywords: JSON.parse(v.keywords ?? '[]') }));
        return pickVariant(jd, variants);
      }));
    } else if (action === 'synced') {
      withDb((db) => markSynced(db, rest[0], rest[1], f.file ?? null));
      console.log(`${rest[0]} now holds ${rest[1]}`);
    } else if (action === 'boards') {
      const boards = [...(await loadConnectors()).values()].filter((c) => c.resumeMode === 'profile').map((c) => c.id);
      print(withDb((db) => staleBoards(db, boards)));
    } else {
      throw new Error('usage: veyro resume build | list | export [slug] | pick --url U | synced <board> <slug> | boards');
    }
  },

  // veyro outreach list [--status needs_you|drafted|sent|...] [--kind ...] | draft <id> '<json>'
  //   | claim <id> | confirm <id> '<json>' | pending     (claim/confirm: LinkedIn notes and DMs via Chrome)
  outreach() {
    const [action, id, json] = argv;
    const f = flags(argv.slice(1));
    withDb((db) => {
      if (action === 'list') print(listOutreach(db, { status: f.status, kind: f.kind, limit: f.limit ? Number(f.limit) : 50 }));
      else if (action === 'draft') print(draftOutreach(db, id, payload(json)));
      else if (action === 'claim') {
        const r = claimOutreach(db, id);
        print(r);
        if (!r.ok) process.exitCode = r.retry_after_seconds ? 4 : 3;
      } else if (action === 'confirm') print(confirmOutreach(db, id, payload(json)));
      else if (action === 'pending') print(pendingOutreach(db));
      else if (action === 'followups') print({ created: createDueFollowups(db, Number(f.days ?? resolveBudget(db, 'followup.after-days').value ?? 7)) });
      else throw new Error('usage: veyro outreach list|draft|claim|confirm|pending|followups [--days 7]');
    });
  },

  // veyro email send <outreach id> [--draft] | preview <id> | send-all [--kind email_cold] [--limit N] | bounces [--days 14] | replies [--days 14] | test
  async email() {
    const [action, id] = argv;
    const f = flags(argv.slice(1));
    const gmail = await getConnector('gmail');
    if (action === 'send') {
      const db = openDb();
      try {
        const r = await gmail.reachout({ db, outreachId: id, draftOnly: Boolean(f.draft) });
        print(r);
        if (!r.ok) process.exitCode = r.retry_after_seconds ? 4 : 3;
      } finally {
        db.close();
      }
    } else if (action === 'preview') {
      // the exact email, resume included, to Rahul's own inbox; the draft stays a draft
      const { buildMessage, send, credentials } = await import('../libs/platform-mail/index.mjs');
      const { loadMe } = await import('../domain/profile/index.mjs');
      const db = openDb();
      try {
        const row = db.prepare('SELECT o.*, v.label, v.content_pdf FROM outreach o LEFT JOIN resume_variants v ON v.id = o.resume_variant_id WHERE o.id = ?').get(Number(id));
        if (!row) throw new Error(`no outreach ${id}`);
        const creds = credentials();
        const name = loadMe().identity.full_name;
        const attachment = row.content_pdf ? { filename: `${name.replace(/\s+/g, '-')}-Resume-${row.label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}.pdf`, content: Buffer.from(row.content_pdf) } : null;
        const ref = await send(buildMessage({ from: creds.user, fromName: name, to: creds.user, subject: `[preview → ${row.target_address}] ${row.subject}`, text: row.body_md, attachment }), creds);
        print({ ok: true, previewed: row.id, to: creds.user, would_go_to: row.target_address, attachment: attachment?.filename ?? null, message_id: ref });
      } finally {
        db.close();
      }
    } else if (action === 'send-all') {
      // every drafted email of a kind, oldest first, each through the same claim gates;
      // a pacing refusal waits out its gap, a cap or kill switch stops the run
      const kind = f.kind ?? 'email_cold';
      const limit = Number(f.limit ?? 1e9);
      const db = openDb();
      try {
        const ids = db.prepare(`SELECT id FROM outreach WHERE kind = ? AND status = 'drafted' ORDER BY id`).all(kind).map((r) => r.id).slice(0, limit);
        let sent = 0;
        for (const oid of ids) {
          let r = await gmail.reachout({ db, outreachId: oid });
          while (!r.ok && r.retry_after_seconds) {
            await new Promise((res) => setTimeout(res, r.retry_after_seconds * 1000 + 500));
            r = await gmail.reachout({ db, outreachId: oid });
          }
          console.log(JSON.stringify({ id: oid, ok: r.ok, to: r.target_address ?? undefined, reasons: r.reasons }));
          if (r.ok) sent++;
          // a cap, the kill switch or a failed send (Gmail limit, login) stops the run; an already-contacted address is skipped
          else if (/daily cap|kill switch|send failed/.test(String(r.reasons ?? ''))) break;
        }
        console.log(JSON.stringify({ sent, of: ids.length }));
      } finally {
        db.close();
      }
    } else if (action === 'verify') {
      // ask each drafted address's mail server whether the mailbox exists; a 'bad' draft is skipped
      // and its contact excluded. catch_all / unknown stay drafted (nothing proven either way).
      const { verifyDomain } = await import('../pipelines/verify-email.mjs');
      const { credentials } = await import('../libs/platform-mail/index.mjs');
      const kind = f.kind ?? 'email_cold';
      const db = openDb();
      try {
        const rows = db.prepare(`SELECT id, target_address FROM outreach WHERE kind = ? AND status = 'drafted' AND target_address LIKE '%@%'`).all(kind);
        const byDomain = {};
        for (const r of rows) (byDomain[r.target_address.split('@')[1].toLowerCase()] ??= []).push(r);
        const tally = {};
        const from = credentials().user;
        for (const [domain, list] of Object.entries(byDomain)) {
          const res = await verifyDomain(domain, [...new Set(list.map((r) => r.target_address.toLowerCase()))], { from });
          for (const r of list) {
            const v = res.get(r.target_address.toLowerCase());
            tally[v.verdict] = (tally[v.verdict] ?? 0) + 1;
            const risk = v.verdict === 'ok' ? 'verified' : v.verdict === 'catch_all' ? 'risky' : null;
            db.prepare('UPDATE outreach SET risk = ? WHERE id = ?').run(risk, r.id);
            if (v.verdict !== 'bad') continue;
            db.prepare(`UPDATE outreach SET status = 'skipped', error = ? WHERE id = ?`).run(`mailbox check: ${v.text}`.slice(0, 200), r.id);
            db.prepare(`UPDATE company_contacts SET status = 'excluded', note = ? WHERE lower(email) = lower(?)`).run(`mailbox check ${new Date().toISOString().slice(0, 10)}: ${v.text}`.slice(0, 200), r.target_address);
            console.log(JSON.stringify({ skipped: r.target_address, reason: v.text }));
          }
        }
        print({ checked: rows.length, ...tally });
      } finally {
        db.close();
      }
    } else if (action === 'bounces') {
      // bounced addresses -> outreach 'bounced' and the contact excluded, so nothing goes there again
      const { findBounces } = await import('../libs/platform-mail/index.mjs');
      const days = Number(f.days ?? 14);
      const db = openDb();
      try {
        const found = await findBounces(new Date(Date.now() - days * 86_400_000));
        for (const b of found) {
          b.outreach = Number(db.prepare(`UPDATE outreach SET status = 'bounced', error = ? WHERE lower(target_address) = ? AND status IN ('sent','sending')`)
            .run(`bounced: ${b.subject}`.slice(0, 200), b.address).changes);
          b.contact = Number(db.prepare(`UPDATE company_contacts SET status = 'excluded', note = ? WHERE lower(email) = ?`)
            .run(`bounced ${String(b.date ?? '').slice(0, 10)}: address not deliverable`, b.address).changes);
        }
        print(found);
      } finally {
        db.close();
      }
    } else if (action === 'replies') {
      const { findReplies } = await import('../libs/platform-mail/index.mjs');
      const days = Number(f.days ?? 14);
      const db = openDb();
      try {
        const targets = db.prepare(`SELECT DISTINCT target_address AS a FROM outreach WHERE status IN ('sent','replied') AND target_address LIKE '%@%'`).all().map((r) => r.a);
        const replies = await findReplies(targets, new Date(Date.now() - days * 86_400_000));
        for (const r of replies) r.marked = markReplied(db, r.from);
        print(replies);
      } finally {
        db.close();
      }
    } else if (action === 'test') {
      const { credentials } = await import('../libs/platform-mail/index.mjs');
      const nodemailer = (await import('nodemailer')).default;
      const creds = credentials();
      await nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: creds }).verify();
      console.log(`Gmail login works for ${creds.user}`);
    } else {
      throw new Error('usage: veyro email send <id> [--draft] | preview <id> | send-all [--kind email_cold] [--limit N] | verify | bounces [--days N] | replies [--days N] | test');
    }
  },

  // veyro find [--connector ats|yc] [--offline] [--no-triage] [--triage-limit 50]
  //   code find steps -> free prefilter -> lean Haiku triage. --offline re-reads caches only.
  async find() {
    const f = flags(argv);
    const { find } = await import('../pipelines/run.mjs');
    const db = openDb();
    try {
      print(await find(db, { connector: f.connector ?? f._[0], offline: Boolean(f.offline), triage: !f['no-triage'], triageLimit: Number(f['triage-limit'] ?? 50) }));
    } finally {
      db.close();
    }
  },

  // veyro research [--connector yc] [--offline]
  async research() {
    const f = flags(argv);
    const { research } = await import('../pipelines/run.mjs');
    const db = openDb();
    try {
      print(await research(db, { connector: f.connector, offline: Boolean(f.offline) }));
    } finally {
      db.close();
    }
  },

  // free prefilter of listings still 'new', then the experience band over every active listing
  screen() {
    const me = loadMe();
    const band = bandOf(me);
    print(withDb((db) => ({
      band: `${band.min}-${band.max} yrs`,
      screened: screening.screenNew(db, { minimumInr: Number(me.compensation?.minimum_lpa ?? 0) * 100_000, band, floorFor: floorFor(db, me) }),
      ...screening.screenBand(db, band),
    })));
  },

  // veyro triage [--limit 50] [--workers 2] [--model haiku]
  async triage() {
    const f = flags(argv);
    const { triage } = await import('../pipelines/triage.mjs');
    const db = openDb();
    try {
      print(await triage(db, { limit: Number(f.limit ?? 50), workers: Number(f.workers ?? 2), model: f.model ?? 'haiku', connector: f.connector ?? f._[0] ?? null }));
    } finally {
      db.close();
    }
  },

  // veyro apps [--status Applied] [--company X] [--limit 50]   the tracker
  apps() {
    const f = flags(argv);
    const where = [];
    const args = [];
    if (f.status) { where.push('a.status = ?'); args.push(f.status); }
    if (f.company) { where.push('a.company_name LIKE ?'); args.push(`%${f.company}%`); }
    print(withDb((db) => db.prepare(`SELECT a.id, a.company_name AS company, a.role, a.status, a.connector, a.channel,
        a.applied_at, a.interview_at, a.score, l.url, a.notes FROM applications a LEFT JOIN listings l ON l.id = a.listing_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY COALESCE(a.applied_at, a.created_at) DESC LIMIT ?`).all(...args, Number(f.limit ?? 50))));
  },

  // veyro doc put --kind report|jd|cover_letter|other --title T --file F [--listing ID] [--application ID]
  // veyro doc list [--kind K] [--application ID] | veyro doc get <id> [--out file]
  doc() {
    const [action, id] = argv;
    const f = flags(argv.slice(1));
    withDb((db) => {
      if (action === 'put') {
        const buf = readFileSync(f.file);
        const binary = /\.(pdf|png|jpe?g)$/i.test(f.file);
        const mime = binary ? (f.file.endsWith('.pdf') ? 'application/pdf' : 'image/png') : 'text/markdown';
        print({ id: putDocument(db, { kind: f.kind, title: f.title ?? f.file, mime, content: binary ? buf : buf.toString('utf8'),
          source_path: f.file, listing_id: f.listing ? Number(f.listing) : null, application_id: f.application ? Number(f.application) : null }) });
      } else if (action === 'list') {
        const where = [];
        const args = [];
        if (f.kind) { where.push('kind = ?'); args.push(f.kind); }
        if (f.application) { where.push('application_id = ?'); args.push(Number(f.application)); }
        print(db.prepare(`SELECT id, kind, title, mime, size_bytes, listing_id, application_id, created_at FROM documents
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT 100`).all(...args));
      } else if (action === 'get') {
        const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(id));
        if (!d) throw new Error(`no document ${id}`);
        if (f.out) {
          writeFileSync(f.out, d.content_blob ?? d.content_text);
          console.log(f.out);
        } else if (d.content_text) console.log(d.content_text);
        else throw new Error('binary document: pass --out <file>');
      } else throw new Error('usage: veyro doc put|list|get');
    });
  },

  // Inside a UI-started run (VEYRO_RUN set): pause until Rahul answers in the UI.
  // veyro ask '{"kind": "question"|"action", "text", "connector", "url", "save_to": "bank"|"me:<path>"}' [--wait 600]
  // exit 0 = answered/done (answer printed), 3 = skipped or no answer in time
  async ask() {
    const f = flags(argv.slice(1));
    const wait = Number(f.wait ?? 600);
    const run = process.env.VEYRO_RUN ? Number(process.env.VEYRO_RUN) : null;
    const id = withDb((db) => ask(db, { ...payload(argv[0]), run }));
    const deadline = Date.now() + wait * 1000;
    for (;;) {
      const p = withDb((db) => getPrompt(db, id));
      if (p.status !== 'waiting') {
        print({ prompt: id, status: p.status, answer: p.answer });
        if (!['answered', 'done'].includes(p.status)) process.exitCode = 3;
        return;
      }
      if (Date.now() > deadline) {
        withDb((db) => expirePrompt(db, id));
        print({ prompt: id, status: 'expired', answer: null });
        process.exitCode = 3;
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  },

  // veyro answer <prompt id> '{"answer": "..."}' | '{"status": "done"|"skipped"}'
  answer() {
    print(withDb((db) => answerPrompt(db, argv[0], payload(argv[1]))));
  },

  // progress line for the UI's live log: veyro log "Naukri: applied 3/10" [--level progress|info|warn|error]
  log() {
    const f = flags(argv);
    const text = f._.join(' ');
    if (!text) throw new Error('usage: veyro log "<text>" [--level progress]');
    withDb((db) => logEvent(db, process.env.VEYRO_RUN ?? f.run, f.level ?? 'progress', text));
  },

  // veyro events <run id> [--after <event id>]   the live log
  events() {
    const f = flags(argv.slice(1));
    print(withDb((db) => events(db, argv[0], f.after ?? 0)));
  },

  // veyro prompts   prompts waiting on Rahul
  prompts() {
    print(withDb((db) => waitingPrompts(db)));
  },

  // veyro questions answer <id> "<answer>"   answer an open question; it joins the answer bank
  questions() {
    const [action, id, ...rest] = argv;
    if (action !== 'answer') throw new Error('usage: veyro questions answer <id> "<answer>"');
    print(withDb((db) => answerQuestion(db, id, rest.join(' '))));
  },

  // veyro profile set <dotted.path> "<value>"     one value in profile/me.yml
  // veyro profile write <file> < content          replace an editable profile file (resume variants rebuild)
  profile() {
    const [action, path, ...rest] = argv;
    if (action === 'set' && path) return print(setMeValue(path, rest.join(' ')));
    if (action === 'write' && path) {
      const rel = path.replace(/^profile\//, '');
      const editable = /^(cv\.md|article-digest\.md|answer-bank\.md|outreach\/[a-z0-9-]+\.md|resume\/[a-z0-9-]+\.md)$/;
      if (!editable.test(rel)) throw new Error(`${rel} is not editable from here`);
      const content = readFileSync(0, 'utf8');
      if (!content.trim()) throw new Error('refusing to write an empty file');
      writeFileSync(profilePath(rel), content.endsWith('\n') ? content : `${content}\n`);
      if (rel.startsWith('resume/')) {
        const r = withDb((db) => buildVariant(db, profilePath(rel)));
        return print({ written: rel, built: r });
      }
      return print({ written: rel });
    }
    throw new Error('usage: veyro profile set <dotted.path> "<value>" | profile write <file> < content');
  },

  // veyro unset <key>   remove a setting (back to the default)
  unset() {
    withDb((db) => db.prepare('DELETE FROM settings WHERE key = ?').run(argv[0]));
    console.log(`${argv[0]} reset to default`);
  },

  // veyro doctor [--chrome] [--force] [--strict]   pre-flight checks
  //   --chrome probes the extension (~$0.03, cached 10 min); --strict exits 3 when a check fails
  doctor() {
    const f = flags(argv);
    const r = withDb((db) => doctorChecks(db, { chrome: Boolean(f.chrome), forceChrome: Boolean(f.force) }));
    print(r);
    if (!r.ok && f.strict) process.exitCode = 3;
  },

  // veyro login status                      sign-in checklist for every board that needs one
  // veyro login set <board> in|out ["why"]   record it (Scan & Apply calls this when it lands on a login page)
  // veyro login check [board ...]            opens a short Claude Code window (Haiku) that checks each board's signed-in page
  async login() {
    const [action, ...rest] = argv;
    const boards = [...(await loadConnectors()).values()].filter((c) => c.requiresLogin);
    if (action === 'set') {
      const [board, state, ...why] = rest;
      if (!boards.some((c) => c.id === board)) throw new Error(`unknown board "${board}" (one of ${boards.map((c) => c.id).join(', ')})`);
      return print(withDb((db) => setLogin(db, board, state, { detail: why.join(' '), by: process.env.VEYRO_RUN ? `run ${process.env.VEYRO_RUN}` : 'rahul' })));
    }
    if (action === 'check') {
      return print(withDb((db) => startUiRun(db, 'logins', { boards: rest })));
    }
    if (action && action !== 'status') throw new Error('usage: veyro login status | set <board> in|out ["why"] | check [board ...]');
    const states = withDb((db) => logins(db, boards.map((c) => c.id)));
    print(boards.map((c) => ({ id: c.id, label: c.label, loginUrl: c.loginUrl, ...states[c.id] })));
  },

  // veyro agent start <find|research|apply|reachout> '<json params>' | stop <run id> | reap
  agent() {
    const [action, a, b] = argv;
    withDb((db) => {
      if (action === 'start') print(startUiRun(db, a, b ? payload(b) : {}));
      else if (action === 'stop') print(stopUiRun(db, a));
      else if (action === 'reap') reapDeadRuns(db);
      else throw new Error('usage: veyro agent start <pipeline> <json> | stop <run id> | reap');
    });
  },

  backup() {
    console.log(withDb((db) => backup(db)));
  },

  // veyro queue [--connector c] [--region india|remote|abroad] [--priority must_apply] [--limit n]
  queue() {
    const f = flags(argv);
    print(withDb((db) => queue(db, { ...f, limit: f.limit ? Number(f.limit) : 25 })));
  },

  async import(source, ...rest) {
    if (source !== 'career-ops') throw new Error('usage: veyro import career-ops [path]');
    const { importCareerOps } = await import('../../scripts/import-career-ops.mjs');
    await importCareerOps(rest[0]);
  },
};

const run = commands[cmd];
if (!run) {
  console.log(`usage: veyro <${Object.keys(commands).join('|')}>`);
  process.exit(cmd ? 1 : 0);
}
try {
  await run(...argv);
} catch (err) {
  console.error(`veyro ${cmd}: ${err.message}`);
  if (process.env.VEYRO_DEBUG) console.error(err.stack);
  process.exit(1);
}
