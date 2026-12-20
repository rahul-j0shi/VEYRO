// What to search for and keep, from the profile instead of fixed rules.
//
//   targets.roles / targets.adjacent (me.yml)  -> role families you want (backend, data, ai, ...)
//   targets.experience_band                     -> seniority words that are out of reach or a stretch
//   profile/targeting.yml (optional)            -> extra title words to keep or drop, and synonyms
//
// classifyTitle(title, targeting) -> { verdict: 'KEEP' | 'STRETCH' | 'DROP', reason }
//   KEEP     the title names one of your role families (or a target role word for word)
//   STRETCH  a generic engineering title ("Software Engineer", "SDE") that triage should read
//   DROP     another family (frontend, sales, ...), a seniority above your band, or your own drop list
import { existsSync, readFileSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { profilePath } from '../profile/index.mjs';

// Role families, each with the words that put a title in it. Order matters only for the reason text.
export const FAMILIES = Object.freeze({
  backend: /\b(back[- ]?end|server[- ]side|api (engineer|developer)|platform engineer|distributed systems|(java|python|golang|go|node(\.js)?|ruby|rails|django|php|scala|rust|c\+\+|\.net|c#) (developer|engineer)|integration engineer)\b/i,
  data: /\b(data (engineer|platform|infrastructure|pipeline)s?|etl|elt|analytics engineer|big data|data warehouse|dataops)\b/i,
  ai: /\b(ai|a\.i\.|ml|machine learning|deep learning|llm|genai|gen ai|generative ai|nlp|computer vision|applied (ai|ml)|mlops|ml ops|ai\/ml|ml\/ai|prompt engineer|agent(ic)? (engineer|developer))\b/i,
  fullstack: /\b(full[- ]?stack)\b/i,
  frontend: /\b(front[- ]?end|ui engineer|ui developer|web developer|react (developer|engineer)|angular|vue(\.js)? developer)\b/i,
  mobile: /\b(ios|android|mobile|flutter|react native|swift developer|kotlin developer)\b/i,
  devops: /\b(devops|dev ops|site reliability|sre|infrastructure engineer|cloud engineer|systems administrator|sysadmin|network engineer)\b/i,
  qa: /\b(qa|quality assurance|sdet|test(ing)? engineer|automation tester|tester)\b/i,
  security: /\b(security engineer|appsec|cyber ?security|penetration|soc analyst)\b/i,
  science: /\b(data scientist|research scientist|scientist|researcher|phd|quant(itative)?)\b/i,
  analyst: /\b(analyst|business intelligence|bi developer)\b/i,
  hardware: /\b(hardware|electrical|mechanical|firmware|embedded|robot(ics)?|fpga|asic|vlsi|chip)\b/i,
  design: /\b(designer|ux|ui\/ux|product design)\b/i,
  product: /\b(product manager|product owner|program manager|project manager|scrum master)\b/i,
  customer: /\b(solutions? (architect|engineer)|sales engineer|pre-?sales|customer success|support engineer|technical support|devrel|developer (advocate|relations)|implementation (engineer|consultant)|forward deployed)\b/i,
  business: /\b(sales|account (executive|manager)|business development|marketing|growth|recruit(er|ing)|talent|hr|human resources|legal|finance|accountant|operations manager|content|writer|community)\b/i,
});
const GENERIC = /\b(software (engineer|developer|development engineer)|sde|swe|developer|engineer|programmer|member of technical staff|mts)\b/i;
const FAMILY_LABEL = { backend: 'backend', data: 'data engineering', ai: 'AI / ML', fullstack: 'full stack', frontend: 'frontend', mobile: 'mobile', devops: 'DevOps / SRE', qa: 'QA', security: 'security', science: 'research / data science', analyst: 'analyst', hardware: 'hardware', design: 'design', product: 'product', customer: 'solutions / support', business: 'business' };

// Seniority words, by the fewest years they usually mean.
const ABOVE = [
  [/\b(vp|vice president|chief|cto|head of|director)\b/i, 10],
  [/\b(principal|distinguished|fellow)\b/i, 9],
  [/\b(staff|senior staff|architect)\b(?<!technical staff)/i, 7],
  [/\b(manager|lead|tech lead|team lead)\b/i, 6],
  [/\bsde[ -]?(iii|3|iv|4)\b|\b(l5|l6|e5|e6)\b/i, 5],
];
const SENIOR = /\b(senior|sr\.?)\b/i;
const INTERN = /\b(intern|internship|apprentice)\b/i;

/** The families a free-text role names ("ML / LLM Infrastructure Engineer" -> ai, devops). */
export function familiesOf(text) {
  return Object.entries(FAMILIES).filter(([, re]) => re.test(String(text ?? ''))).map(([f]) => f);
}

const asList = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() && v !== 'ASK' ? v.split(',') : []).map((s) => String(s).trim()).filter(Boolean);

/** Targeting from me.yml (+ profile/targeting.yml when present). */
export function targetingFrom(me = {}, file = profilePath('targeting.yml')) {
  const extra = existsSync(file) ? loadYaml(readFileSync(file, 'utf8')) ?? {} : {};
  const primary = [...asList(me.targets?.roles), ...asList(extra.roles)];
  const adjacent = asList(me.targets?.adjacent);
  const roles = [...primary, ...adjacent];
  // Only your main roles open a whole family; an adjacent role ("Forward Deployed Engineer") is
  // matched as a phrase, so it doesn't pull in its family ("Customer Success").
  const families = new Set(primary.flatMap(familiesOf));
  for (const f of asList(extra.families)) if (FAMILIES[f]) families.add(f);
  const band = me.targets?.experience_band ?? {};
  return {
    roles,
    families,
    keep: asList(extra.keep).map((w) => w.toLowerCase()),
    drop: asList(extra.drop).map((w) => w.toLowerCase()),
    bandMin: Number.isFinite(Number(band.min)) ? Number(band.min) : null,
    bandMax: Number.isFinite(Number(band.max)) ? Number(band.max) : null,
  };
}

// The defaults when no profile is loaded (tests, first run): the three families the example profile targets.
export const DEFAULT_TARGETING = Object.freeze({ roles: ['Backend Engineer', 'Data Engineer', 'AI Engineer'], families: new Set(['backend', 'data', 'ai']), keep: [], drop: [], bandMin: 2, bandMax: 3 });

// A role as the phrases a title has to contain: "ML / LLM Infrastructure Engineer" -> ["ml", "llm infrastructure engineer"].
const rolePhrases = (role) => role.toLowerCase().replace(/\(.*?\)/g, ' ').split(/\s*\/\s*/).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 1);
const hasPhrase = (low, phrase) => new RegExp(`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(low);

export function classifyTitle(title, t = DEFAULT_TARGETING) {
  const s = String(title ?? '');
  const low = s.toLowerCase();
  const own = t.drop.find((w) => low.includes(w));
  if (own) return { verdict: 'DROP', reason: `title: ${own} (your drop list)` };

  const max = t.bandMax ?? 99;
  for (const [re, years] of ABOVE) {
    const m = re.exec(s);
    if (m && years > max + 2) return { verdict: 'DROP', reason: `title: ${m[0]} (above your band)` };
  }
  if (INTERN.test(s) && (t.bandMin ?? 0) >= 1) return { verdict: 'DROP', reason: 'title: internship' };

  const kept = t.keep.find((w) => low.includes(w));
  const fams = familiesOf(s);
  const wanted = fams.filter((f) => t.families.has(f));
  const literal = t.roles.find((r) => rolePhrases(r).some((p) => p.includes(' ') || p.length > 4 ? hasPhrase(low, p) : false));
  const senior = SENIOR.test(s) && max < 5;
  if (kept || wanted.length || literal) {
    const why = kept ? `matches "${kept}"` : wanted.length ? FAMILY_LABEL[wanted[0]] : `matches ${literal}`;
    return senior ? { verdict: 'STRETCH', reason: `${why}, senior title` } : { verdict: 'KEEP', reason: why };
  }
  // full stack counts as backend-adjacent when you target backend
  if (fams.includes('fullstack') && t.families.has('backend')) return { verdict: 'STRETCH', reason: 'full stack (has backend work)' };
  if (fams.length) return { verdict: 'DROP', reason: `title: ${FAMILY_LABEL[fams[0]]} isn't one of your target roles` };
  if (GENERIC.test(s)) return { verdict: 'STRETCH', reason: 'generic engineering title' };
  return { verdict: 'DROP', reason: "title: not one of your target roles" };
}

/** Search terms for a board, from your roles: the role names, shortest form first, deduplicated. */
export function searchTerms(t = DEFAULT_TARGETING) {
  const out = [];
  for (const r of t.roles) {
    const clean = r.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    for (const part of clean.split(/\s*\/\s*/)) {
      const term = /engineer|developer/i.test(part) ? part : `${part} Engineer`;
      if (!out.some((o) => o.toLowerCase() === term.toLowerCase())) out.push(term);
    }
  }
  return out;
}

/** "2+ years" style text and a numeric range for board filters, from your experience and band. */
export function experienceQuery(me = {}, t = DEFAULT_TARGETING) {
  const min = t.bandMin ?? 0;
  const max = t.bandMax ?? min + 2;
  return { text: `${min}+ years`, min: Math.max(0, min - 1), max: max + 1 };
}
