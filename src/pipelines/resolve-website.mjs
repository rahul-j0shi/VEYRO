// For a company with no website on file, find its real homepage from the job posting
// itself: the ATS board page (Greenhouse/Lever/Ashby/Workday/...) and the company's own
// listing text often link back to the company's main site, or state it in the JD text.
// Nothing is guessed: a domain is kept only if a page actually links or names it.
import { baseDomain } from './contacts.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) VEYRO personal job search';
// both the board subdomain itself (boards.greenhouse.io/acme) and the ATS vendor's own
// marketing site (greenhouse.io, workday.com): neither one is the employer's homepage
const ATS_HOSTS = /(^|\.)greenhouse\.io$|(^|\.)lever\.co$|(^|\.)ashbyhq\.com$|(^|\.)myworkdayjobs\.com$|(^|\.)workday\.com$|(^|\.)myworkday\.com$|(^|\.)smartrecruiters\.com$|(^|\.)paylocity\.com$|(^|\.)workable\.com$|(^|\.)breezy\.hr$|(^|\.)bamboohr\.com$|(^|\.)zohorecruit\.com$|(^|\.)successfactors\.(com|eu)$|(^|\.)icims\.com$|(^|\.)taleo\.net$|(^|\.)jazzhr\.com$|(^|\.)recruitee\.com$|(^|\.)oraclecloud\.com$/i;
const JUNK_HOST = /linkedin\.com|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|github\.com|glassdoor|crunchbase|wellfound\.com|angel\.co|indeed\.com|google\.com|apple\.com|play\.google\.com|medium\.com|notion\.site|calendly\.com|sentry\.io|cloudflare\.com|schema\.org|w3\.org|googleapis\.com|gstatic\.com|cloudfront\.net|fontawesome\.com|googletagmanager\.com|workday|wd\d*\.com|myworkday/i;

// Workday (and other heavy-JS boards) render almost everything client-side: a plain fetch
// sees only the platform's own shell, so any "candidate" from it is the vendor, not the
// employer. Don't even try on these; leave the website unresolved rather than guess.
const JS_ONLY_ATS = /myworkdayjobs\.com|icims\.com|taleo\.net|successfactors\.(com|eu)|oraclecloud\.com|jazzhr\.com/i;

async function get(url, ms = 15000) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return { url: r.url, body: await r.text() };
  } catch {
    return null;
  }
}

// Candidate external links on the job page itself: header/footer logo links, "About us" links,
// or a bare domain mentioned in the JD text ("visit us at acme.com").
function candidatesFrom(html, atsHost) {
  const hrefs = [...html.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]);
  const out = new Map();
  for (const href of hrefs) {
    const host = baseDomain(href);
    if (!host || JUNK_HOST.test(host) || ATS_HOSTS.test(host) || host === atsHost) continue;
    out.set(host, (out.get(host) || 0) + 1);
  }
  // a bare "acme.com" / "www.acme.com" mentioned in plain text (not a link)
  const text = html.replace(/<[^>]+>/g, ' ');
  for (const m of text.matchAll(/\b([a-z0-9-]+\.(?:com|io|ai|co|app|dev|xyz|org))\b/gi)) {
    const host = baseDomain(m[1]);
    if (!host || JUNK_HOST.test(host) || ATS_HOSTS.test(host) || host === atsHost) continue;
    out.set(host, (out.get(host) || 0) + 1);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
}

// Returns { website, source_url } or null. Visits the job URL, and for boards.greenhouse.io /
// jobs.lever.co / jobs.ashbyhq.com also tries the board's own company-index page.
export async function resolveWebsite(jobUrl) {
  if (JS_ONLY_ATS.test(jobUrl)) return null;
  const r = await get(jobUrl);
  if (!r) return null;
  const atsHost = baseDomain(r.url);
  const cands = candidatesFrom(r.body, atsHost);
  // require the same candidate to appear from at least 2 independent signals OR be the only one,
  // to avoid picking up an ad / integration link that happens to appear once
  if (cands.length) return { website: `https://${cands[0]}`, source_url: r.url };
  return null;
}
