// Find the email addresses a company publishes, and where. Nothing is guessed: an address is
// kept only if a page or a repository shows it, and every row records the URL it came from.
//
//   website  home page, sitemap pages that look like about/team/contact/careers/legal, the
//            usual paths (/contact, /privacy, /terms, /imprint, ...), /.well-known/security.txt.
//            Cloudflare-obfuscated addresses (data-cfemail) are decoded, not guessed.
//   postings the company's own job descriptions already stored in listings.
//   github   the company's GitHub org (from YC, or found by its website): the org's public email,
//            then commit authors on the company's own domain in its non-fork repos.
//
// Off-domain addresses (gmail, etc.) are recorded as 'excluded': personal inboxes stay out of outreach.
import { spawnSync } from 'node:child_process';
import { now, tx } from '../db/index.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const EMAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}/gi;
const GENERIC = /^(contact|hello|hi|hey|info|team|support|help|jobs|careers|career|hiring|talent|recruit|recruiting|people|hr|founders|press|media|sales|security|privacy|dpo|legal|partners|partnerships|admin|office|investors|ops|billing|feedback|community|tech|dev|engineering|eng|care|mail|enquiries|inquiries|mediainquiries|questions|apply|recruitment|notices|gdpr|compliance|abuse|webmaster|marketing|hr)([._+-].*)?$/i;
const JUNK = /\.(png|jpe?g|gif|svg|webp|avif|css|js)$|@(2x|3x)|sentry|wixpress|example\.(com|org)|domain\.com|yourcompany|email\.com|test\.com|noreply|no-reply|donotreply|users\.noreply\.github\.com|bot@|\[bot\]/i;
const LIKELY = /about|team|contact|career|jobs|join|hiring|company|legal|imprint|impressum|mentions|privacy|terms|security|press|people|founder/i;
const PATHS = ['/', '/contact', '/contact-us', '/about', '/about-us', '/team', '/company', '/careers', '/jobs',
  '/privacy', '/privacy-policy', '/terms', '/terms-of-service', '/legal', '/imprint', '/impressum',
  '/mentions-legales', '/security', '/press', '/.well-known/security.txt'];

export function baseDomain(url) {
  try {
    return new URL(/^https?:/.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

// Cloudflare email protection: hex string, first byte is the XOR key.
export function decodeCfEmail(hex) {
  const k = parseInt(hex.slice(0, 2), 16);
  let s = '';
  for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k);
  return s;
}

// Every address in a page, with ~80 chars of surrounding text as evidence.
export function extractEmails(html) {
  const found = new Map();
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const add = (email, at) => {
    // a mailto link may carry ?subject=... (sometimes percent-encoded): the address ends before it
    const e = email.toLowerCase().split('?')[0].replace(/[.,;:)\]]+$/, '');
    if (JUNK.test(e) || found.has(e)) return;
    const plain = text.slice(Math.max(0, at - 160), at + 160).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    found.set(e, plain.slice(0, 200));
  };
  for (const m of text.matchAll(/mailto:([^"'?>\s]+)/gi)) add(decodeURIComponent(m[1]), m.index);
  for (const m of text.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) add(decodeCfEmail(m[1]), m.index);
  for (const m of text.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi)) add(decodeCfEmail(m[1]), m.index);
  for (const m of text.matchAll(EMAIL)) add(m[0], m.index);
  return found;
}

async function get(url, ms = 15000) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    const type = r.headers.get('content-type') ?? '';
    if (!/text|xml|json/.test(type)) return null;
    return { url: r.url, body: await r.text() };
  } catch {
    return null;
  }
}

async function sitemapUrls(origin) {
  const out = new Set();
  let nested = 0;
  for (const p of ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-0.xml']) {
    const r = await get(origin + p, 10000);
    if (!r) continue;
    for (const m of r.body.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const u = m[1].trim();
      if (/\.xml$/.test(u)) {
        // big sites nest hundreds of sitemaps; the pages that publish addresses sit in the first few
        if (++nested > 5) continue;
        const sub = await get(u, 10000);
        if (sub) for (const n of sub.body.matchAll(/<loc>([^<]+)<\/loc>/g)) out.add(n[1].trim());
      } else out.add(u);
    }
    if (out.size) break;
  }
  return [...out];
}

export async function crawlWebsite(website, { maxPages = 40, log = () => {} } = {}) {
  const domain = baseDomain(website);
  if (!domain) return { domain: null, pages: 0, emails: [] };
  const origin = `https://${new URL(/^https?:/.test(website) ? website : `https://${website}`).hostname}`;
  const urls = new Set(PATHS.map((p) => origin + p));
  const sm = (await sitemapUrls(origin)).filter((u) => baseDomain(u)?.endsWith(domain));
  // language duplicates (/fr/, /de/...) add nothing: keep one copy of each path
  for (const u of sm.filter((u) => LIKELY.test(u) && !/\/(fr|de|es|it|pt|nl|ja|zh)\//.test(new URL(u).pathname)).slice(0, maxPages)) urls.add(u);
  const emails = new Map();
  let pages = 0;
  const queue = [...urls].slice(0, maxPages + PATHS.length);
  const worker = async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      const r = await get(u, 10000);
      if (!r || baseDomain(r.url) && !baseDomain(r.url).endsWith(domain.split('.').slice(-2).join('.'))) continue;
      pages++;
      for (const [e, ev] of extractEmails(r.body)) if (!emails.has(e)) emails.set(e, { email: e, source_kind: u.endsWith('security.txt') ? 'security.txt' : 'website', source_url: r.url, evidence: ev });
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  log(`website ${domain}: ${pages} pages, ${emails.size} addresses`);
  return { domain, pages, emails: [...emails.values()] };
}

function gh(path) {
  const r = spawnSync('gh', ['api', '-H', 'Accept: application/vnd.github+json', path], { encoding: 'utf8', timeout: 30000 });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

// The company's GitHub org: YC's github_url if set; else an org whose website or email is on the company domain.
export function findGithubOrg(company, domain) {
  const fromYc = (company.github || '').match(/github\.com\/([^/?#]+)/i)?.[1];
  const candidates = [fromYc, domain?.split('.')[0], company.name?.toLowerCase().replace(/[^a-z0-9]+/g, '')].filter(Boolean);
  for (const login of [...new Set(candidates)]) {
    const org = gh(`/orgs/${login}`);
    if (!org) continue;
    const site = baseDomain(org.blog || '') || '';
    const mail = (org.email || '').split('@')[1] || '';
    if (login === fromYc || (domain && (site.endsWith(domain) || mail.endsWith(domain)))) return org;
  }
  return null;
}

export function crawlGithub(company, domain, { maxRepos = 8, log = () => {} } = {}) {
  const org = findGithubOrg(company, domain);
  if (!org) { log('github: no org on the company domain'); return { org: null, emails: [] }; }
  const out = new Map();
  if (org.email) out.set(org.email.toLowerCase(), { email: org.email.toLowerCase(), source_kind: 'github-org', source_url: org.html_url, evidence: `GitHub org profile email (${org.login})` });
  const repos = (gh(`/orgs/${org.login}/repos?per_page=100&sort=pushed`) || []).filter((r) => !r.fork).slice(0, maxRepos);
  for (const repo of repos) {
    const commits = gh(`/repos/${org.login}/${repo.name}/commits?per_page=100`) || [];
    for (const c of Array.isArray(commits) ? commits : []) {
      const a = c.commit?.author;
      const e = (a?.email || '').toLowerCase();
      if (!e || JUNK.test(e) || out.has(e)) continue;
      out.set(e, { email: e, source_kind: 'github-commit', source_url: c.html_url, evidence: `commit author "${a.name}" in ${org.login}/${repo.name}`, person_name: a.name,
        github_login: c.author?.login ?? null });
    }
  }
  // a commit author's GitHub profile may state their role ("Parallel CTO")
  for (const v of out.values()) {
    if (v.source_kind !== 'github-commit' || !v.github_login) continue;
    const u = gh(`/users/${v.github_login}`);
    if (u?.name) v.person_name = u.name;
    if (u?.bio) v.person_title = u.bio.slice(0, 120);
  }
  log(`github ${org.login}: ${repos.length} repos, ${out.size} addresses`);
  return { org: org.login, emails: [...out.values()] };
}

export function classify(email, domain) {
  const [local, host] = email.split('@');
  const onDomain = domain && (host === domain || host.endsWith('.' + domain) || host.split('.').slice(-2).join('.') === domain.split('.').slice(-2).join('.'));
  return {
    kind: GENERIC.test(local) ? 'generic' : 'person',
    status: onDomain ? 'found' : 'excluded',
    note: onDomain ? null : `off-domain (${host}): personal or third-party inbox, kept out of outreach`,
  };
}

export async function crawlCompany(db, companyId, { log = console.error } = {}) {
  const c = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!c) throw new Error(`no company ${companyId}`);
  if (!c.website) return { company: c.name, error: 'no website on record' };
  const web = await crawlWebsite(c.website, { log });
  const git = crawlGithub(c, web.domain, { log });
  // the company's own job postings sometimes name an address ("send your work to founders@...")
  const postings = [];
  for (const l of db.prepare(`SELECT url, jd_text FROM listings WHERE company_id = ? AND jd_text IS NOT NULL`).all(c.id)) {
    for (const [e, ev] of extractEmails(l.jd_text)) postings.push({ email: e, source_kind: 'job-posting', source_url: l.url, evidence: ev });
  }
  const all = [...web.emails, ...git.emails, ...postings];
  // A second domain the company owns (an old or alternate name) redirects to its website.
  // Only that counts: an address on any other domain stays excluded.
  const PERSONAL = /^(gmail|googlemail|yahoo|outlook|hotmail|icloud|proton|protonmail|live|aol|me)\./i;
  const aliases = new Map();
  for (const host of new Set(all.map((e) => e.email.split('@')[1]))) {
    if (!web.domain || !host || host.endsWith(web.domain) || PERSONAL.test(host)) continue;
    const r = await get(`https://${host}`, 10000);
    const lands = r && baseDomain(r.url);
    if (lands && web.domain && lands.endsWith(web.domain)) aliases.set(host, `${host} redirects to ${lands}`);
  }
  const t = now();
  const up = db.prepare(`INSERT INTO company_contacts (company_id, email, kind, person_name, person_title, source_kind, source_url, evidence, status, note, found_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (company_id, email) DO UPDATE SET
      person_name = COALESCE(excluded.person_name, person_name), person_title = COALESCE(excluded.person_title, person_title),
      kind = excluded.kind, status = excluded.status, note = excluded.note`);
  tx(db, () => {
    for (const e of all) {
      const host = e.email.split('@')[1];
      const k = aliases.has(host) ? { ...classify(e.email, host), note: `company alias domain: ${aliases.get(host)}` } : classify(e.email, web.domain);
      up.run(c.id, e.email, k.kind, e.person_name ?? null, e.person_title ?? null, e.source_kind, e.source_url, e.evidence ?? null, k.status, k.note, t);
    }
    db.prepare(`INSERT INTO company_research (company_id, crawled_at) VALUES (?, ?)
      ON CONFLICT (company_id) DO UPDATE SET crawled_at = excluded.crawled_at`).run(c.id, t);
  });
  const rows = db.prepare(`SELECT email, kind, status, source_kind FROM company_contacts WHERE company_id = ? ORDER BY status, kind`).all(c.id);
  return { company: c.name, domain: web.domain, pages: web.pages, github: git.org, found: rows.filter((r) => r.status === 'found').map((r) => `${r.email} (${r.kind}, ${r.source_kind})`),
    excluded: rows.filter((r) => r.status === 'excluded').length };
}
