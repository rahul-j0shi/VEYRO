// Fuzzy company identity: "is this the same employer?" for names typed by hand.
//
// Names are tokenized, case/diacritic-folded, and split into all tokens and DISTINCTIVE
// tokens (generic industry/legal words removed), then tiered:
//   exact   full folded key equal          "GE HealthCare" ~ "GE Healthcare"
//   strong  distinctive token sets EQUAL   "Siemens"       ~ "Siemens Digital Industries Software"
//   weak    distinctive tokens overlap     "Epic Systems"  ~ "Epic Games"
// Strong requires set EQUALITY, not containment, and substring matching is never used, so
// "Loop" never matches "Loopio".

import { normalizeTextKey } from '../tracker-parse.mjs';
import { LEGAL_SUFFIXES, GENERIC_DESCRIPTORS } from '../tracker-utils.mjs';
import { asciiFold } from './ascii-fold.mjs';

/**
 * Tokens carrying no identifying signal: legal suffixes, corporate filler, and
 * the industry words that dominate this pipeline's verticals. Removing them is
 * what makes subset matching safe — two health companies must not match on
 * "health" alone. Placeholder markers (stealth, undisclosed, …) are included so
 * anonymized tracker rows reduce to zero distinctive tokens and drop out as
 * targets entirely rather than matching arbitrary connections.
 */
const LEGAL_FORMS = new Set([
  'inc', 'incorporated', 'llc', 'llp', 'ltd', 'limited', 'corp', 'corporation',
  'co', 'company', 'gmbh', 'mbh', 'ag', 'kg', 'sa', 'sas', 'sarl', 'bv', 'nv',
  'ab', 'oy', 'as', 'aps', 'plc', 'pty', 'srl', 'spa', 'kk', 'pte', 'pvt',
]);
const GENERIC = new Set([
  // articles / conjunctions
  'the', 'a', 'an', 'and', 'of', 'for',
  // legal forms
  ...LEGAL_FORMS,
  // corporate filler
  'holdings', 'holding', 'group', 'groupe', 'international', 'global',
  'worldwide', 'enterprises', 'enterprise', 'ventures', 'capital', 'partners',
  'associates', 'consulting', 'consultancy', 'industries', 'industrial',
  // sector words common enough to be noise in this funnel
  'technologies', 'technology', 'tech', 'software', 'systems', 'system',
  'solutions', 'solution', 'services', 'service', 'labs', 'lab', 'digital',
  'data', 'cloud', 'ai', 'health', 'healthcare', 'medical', 'media', 'network',
  'networks', 'platform', 'platforms', 'security', 'cybersecurity', 'cyber',
  'financial', 'finance', 'insurance', 'energy', 'studio', 'studios',
  // anonymized-posting placeholders
  'stealth', 'startup', 'unknown', 'confidential', 'undisclosed', 'anon',
  'anonymous', 'client', 'various',
]);

/**
 * Fold a single token to a comparison key.
 *
 * Delegates to lib/ascii-fold.mjs — the tree's canonical name-folding rule —
 * rather than hand-rolling one. A naive NFKD-plus-strip-marks fold silently
 * misses NON-DECOMPOSING Latin, where the stroke or bar is part of the glyph
 * and no combining mark exists to remove: `Ørsted` never matched `Orsted`,
 * `Işık` never matched `Isik`, `Straße` never matched `Strasse`. asciiFold
 * carries the vetted mapping for those (ø→o, æ→ae, ß→ss, ı→i, ŋ→ng, …).
 *
 * `punctuation: 'delete'` because this runs per-token, AFTER companyTokens has
 * already split on punctuation — the word-splitting asciiFold's default 'space'
 * mode provides has happened by then, and re-splitting here would silently
 * produce two tokens where the caller counted one.
 *
 * FALLBACK. asciiFold returns '' for text with no Latin content (CJK, Cyrillic,
 * Greek) — the right answer when the comparison target is an ASCII hostname or
 * ATS slug, but wrong here: both sides of this join are free text, so 株式会社X
 * must still match 株式会社X. When the ASCII fold empties a non-empty token, fall
 * back to normalizeTextKey, which preserves script (and with it the Devanagari
 * क/का distinction that tracker-parse.mjs exists to protect).
 */
export function foldToken(token) {
  const raw = String(token);
  const folded = asciiFold(raw, { punctuation: 'delete' });
  if (folded) return folded;
  return normalizeTextKey(raw);
}

/**
 * Join each run of single-letter tokens that spells a legal form into that one
 * token. The split on punctuation turns "Acme L.L.C." into acme, l, l, c and
 * "Novo Nordisk A/S" into novo, nordisk, a, s: the letters are not the generic
 * "llc" or "as" that GENERIC drops, so they stayed distinctive and a dotted
 * legal form demoted an exact employer to a weak match, which is hidden by
 * default. A run that spells no legal form ("A.P. Moller") is left as it was.
 * tracker-utils.mjs's corporate-form check joins the same runs.
 *
 * @param {string[]} tokens
 * @returns {string[]}
 */
function joinDottedLegalForms(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    let j = i;
    while (j < tokens.length && [...tokens[j]].length === 1) j++;
    if (j - i > 1 && LEGAL_FORMS.has(tokens.slice(i, j).join(''))) {
      out.push(tokens.slice(i, j).join(''));
      i = j;
    } else if (j > i) {
      out.push(...tokens.slice(i, j));
      i = j;
    } else {
      out.push(tokens[i]);
      i++;
    }
  }
  return out;
}

/**
 * Split a company name into folded tokens.
 *
 * Parentheticals are dropped: tracker rows carry agency or disambiguation
 * context inline ("FORT (client undisclosed)", "Anon Cybersecurity Co.
 * (Harnham)") and that text is not part of the employer's name. The bracketed
 * content is returned separately so callers can index it as its own target —
 * knowing someone at the agency is a warm intro too.
 *
 * @param {string} name
 * @returns {{all: string[], distinctive: string[], key: string, parenthetical: string|null}}
 */
export function companyTokens(name) {
  const raw = String(name || '');
  const parens = [...raw.matchAll(/\(([^)]*)\)/g)].map(m => m[1].trim()).filter(Boolean);
  const base = raw.replace(/\([^)]*\)/g, ' ');
  const all = joinDottedLegalForms(base
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map(foldToken)
    .filter(Boolean));
  return {
    all,
    distinctive: all.filter(t => !GENERIC.has(t)),
    // Concatenated deliberately, NOT space-joined. LinkedIn employer strings
    // vary in spacing far more than they vary in words: "GoDaddy"/"Go Daddy",
    // "PayPal"/"Pay Pal", "Salesforce"/"Sales Force", "ServiceNow"/"Service
    // Now" are all the same employer typed two ways, and only a separator-free
    // key matches them. The cost is that "A B" and "AB" collide; the benefit is
    // five real variants per the tests below, and a contrived collision still
    // has to survive a human reading both raw names in the output.
    key: all.join(''),
    parenthetical: parens.length ? parens.join(' ') : null,
  };
}

/**
 * Compare two tokenized company names.
 *
 * @returns {'exact'|'strong'|'weak'|null} null when the names are unrelated.
 */
export function matchCompany(a, b) {
  if (!a.key || !b.key) return null;
  if (a.key === b.key) return 'exact';

  const da = new Set(a.distinctive);
  const db = new Set(b.distinctive);
  // A name made entirely of generic words ("Stealth Startup") has no identity
  // to match on — only full-key equality above can pair it.
  if (!da.size || !db.size) return null;

  const shared = [...da].filter(t => db.has(t));
  if (!shared.length) return null;

  // Strong requires the distinctive sets to be EQUAL, not merely nested. Mere
  // containment reads as a match but is not: "Epic" ⊆ "Epic Games" and "Blue" ⊆
  // "Blue Cloud Ventures" are different companies from Epic Systems and Optimal
  // Blue. An extra distinctive token on either side changes the entity; only
  // generic filler may differ, which is exactly what "Siemens" ~ "Siemens
  // Digital Industries Software" and "Akamai" ~ "Akamai Technologies" do.
  const identical = da.size === db.size && shared.length === da.size;
  // Two-letter overlaps are coincidence as often as signal ("GE" ~ "GE Inc").
  const substantive = shared.some(t => t.length >= 3);
  if (identical && substantive) return 'strong';
  return 'weak';
}

// --- CSV parsing (RFC 4180) -----------------------------------------------

/**
 * Parse CSV text into rows of raw cells. Handles quoted fields, doubled quotes
 * as escapes, and newlines inside quotes — LinkedIn quotes any Position or
 * Company containing a comma ("Director, Strategic Accounts").
 *
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      if (c === '\r' && s[i + 1] === '\n') { field += '\n'; i += 2; continue; }
      field += c; i++; continue;
    }
    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/**
 * A strict company key: lowercase, punctuation and parentheticals dropped, trailing
 * legal-entity suffixes chain-stripped,
 * then at most one trailing generic word ("Acme Technologies" -> "acme").
 *
 * @param {string} name
 * @returns {string}
 */
export function normalizeCompanyName(name) {
  let key = String(name ?? '')
    // NFKC before folding so full-width and half-width spellings of the same
    // name compare equal, matching the shared normalizeTextKey() contract.
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/&/g, ' and ')
    // Letters and digits of ANY script, not just [a-z0-9], and combining marks: Indic
    // matras have no precomposed form.
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of LEGAL_SUFFIXES) {
      const re = new RegExp(`\\s${suffix}$`);
      if (re.test(key)) {
        key = key.replace(re, '').trim();
        changed = true;
      }
    }
  }

  for (const word of GENERIC_DESCRIPTORS) {
    const re = new RegExp(`\\s${word}$`);
    if (re.test(key)) {
      key = key.replace(re, '').trim();
      break;
    }
  }

  return key;
}
