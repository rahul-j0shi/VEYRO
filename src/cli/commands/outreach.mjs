// Outreach: leads and drafts, Gmail sending, cold emails, company contacts, YC harvest.
import { readFileSync } from 'node:fs';
import { listOutreach, draftOutreach, claimOutreach, confirmOutreach, pendingOutreach, markReplied, createDueFollowups } from '../../domain/outreach/index.mjs';
import { getConnector } from '../../connectors/registry.mjs';
import { openDb } from '../../db/index.mjs';
import { recordOutreach } from '../../domain/applications/tracker.mjs';
import { normalizeCompany } from '../../db/index.mjs';
import { resolveBudget } from '../../domain/budgets/index.mjs';
import { BudgetError } from '../../domain/outreach/index.mjs';
import { flags, payload, print, withDb } from '../helpers.mjs';

export default (argv) => ({
  // veyro cold import <file.json>
  //   [{company_id, tier, fit, evidence, resume?: backend|data-ai|none, core:{role, hook, open, believe?, done, bring[], gap?, new_domain?, logistics}}]
  //   -> company_research, and one email_cold per published address, rendered for that reader
  //   (core/cold-email.mjs). Existing drafts are re-rendered; anything already sent is left alone.
  async cold() {
    const [action, file] = argv;
    if (action !== 'import' || !file) throw new Error('usage: veyro cold import <file.json>');
    const { renderCold, loadColdVoice, knownFirstNames } = await import('../../domain/outreach/cold-email.mjs');
    const voice = loadColdVoice();
    const items = JSON.parse(readFileSync(file, 'utf8'));
    withDb((db) => {
      const out = [];
      const names = knownFirstNames(db);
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
          const m = renderCold(it.core, c.name, a, founders, { attached: Boolean(variantId), voice, names });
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
  //   [{company_id, fit, evidence:[{jd_asks,you_did,source}], subject, body, resume, tier}] ->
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
    const { harvestYc } = await import('../../pipelines/yc-harvest.mjs');
    const { crawlCompany } = await import('../../pipelines/contacts.mjs');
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
    const { crawlCompany } = await import('../../pipelines/contacts.mjs');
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
        const r = await (f.draft ? gmail.draft : gmail.send)({ db, outreachId: id });
        print(r);
        if (!r.ok) process.exitCode = r.retry_after_seconds ? 4 : 3;
      } finally {
        db.close();
      }
    } else if (action === 'preview') {
      // the exact email, resume included, to your own inbox; the draft stays a draft
      const { buildMessage, send, credentials } = await import('../../libs/platform-mail/index.mjs');
      const { loadMe } = await import('../../domain/profile/index.mjs');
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
          let r = await gmail.send({ db, outreachId: oid });
          while (!r.ok && r.retry_after_seconds) {
            await new Promise((res) => setTimeout(res, r.retry_after_seconds * 1000 + 500));
            r = await gmail.send({ db, outreachId: oid });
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
      const { verifyDomain } = await import('../../pipelines/verify-email.mjs');
      const { credentials } = await import('../../libs/platform-mail/index.mjs');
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
      const { findBounces } = await import('../../libs/platform-mail/index.mjs');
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
      const { findReplies } = await import('../../libs/platform-mail/index.mjs');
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
      const { credentials } = await import('../../libs/platform-mail/index.mjs');
      const nodemailer = (await import('nodemailer')).default;
      const creds = credentials();
      await nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: creds }).verify();
      console.log(`Gmail login works for ${creds.user}`);
    } else {
      throw new Error('usage: veyro email send <id> [--draft] | preview <id> | send-all [--kind email_cold] [--limit N] | verify | bounces [--days N] | replies [--days N] | test');
    }
  },
});
