// Reading a board's job cards with one ready-made page script, instead of a session working out
// selectors on every run. A connector describes its cards in descriptor.cards (CSS selectors only):
//
//   item     one element per job: the card itself, or the job link inside it
//   within   the card, as the closest ancestor of item matching this (default: item)
//   title    the title inside the card (the last match; default: item's first line)
//   company  the company inside the card; or group: the closest ancestor whose first line is the company
//   link     the job link inside the card (default: item if it is a link, else the card's first link)
//   ref      { find, attr, prefix } when the job id is an attribute rather than a link
//   url      the job's address from its ref, e.g. https://board.example/jobs?id={ref} (default: the link's path)
//   date     a regex with groups d, m, y (2 digits each) when the ref holds the posting date
//   detail   the pane or page section that holds the full JD
//
// The script prints "ref | title | company | everything else on the card", which `veyro cards <board>`
// takes on stdin. Chrome's script tool cuts output near 1,000 characters, so long text comes in parts.

const PART = 900;

/** Runs in the page (its source is sent there), so it can't use anything from this file. */
/* c8 ignore start */
export function readCardsInPage(S, PART) {
  const clean = (s) => String(s ?? '').replace(/[|?&=]/g, ' ').replace(/\s+/g, ' ').trim();
  const noise = /^(apply|apply now|easy apply|quick apply|save|saved|share|hide|view job|view more|new|be an early applicant|\W*)$/i;
  // One piece per labelled bit of a card, also when the page puts them on one line with no space between:
  // an element with text of its own is a piece, any other is the sum of its children.
  const pieces = (n) => ([...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim())
    ? String(n.innerText ?? '').split('\n')
    : [...n.children].filter((c) => c.getClientRects().length || c.children.length).flatMap(pieces)).map(clean).filter(Boolean);
  const seen = new Set();
  const rows = [];
  for (const el of document.querySelectorAll(S.item)) {
    const card = S.within ? el.closest(S.within) : el;
    if (!card || !el.getClientRects().length) continue; // hidden or decoy cards
    let ref;
    if (S.ref) {
      const holder = el.matches(S.ref.find) ? el : card.querySelector(S.ref.find);
      ref = holder?.getAttribute(S.ref.attr)?.replace(S.ref.prefix ?? '', '');
    } else {
      const link = S.link ? card.querySelector(S.link) : el.matches('a[href]') ? el : card.querySelector('a[href]');
      ref = link && new URL(link.href, location.href).pathname;
    }
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    const title = clean(S.title ? [...card.querySelectorAll(S.title)].at(-1)?.innerText : pieces(el)[0]);
    const company = clean(S.company ? card.querySelector(S.company)?.innerText : S.group && el.closest(S.group) ? pieces(el.closest(S.group))[0] : '');
    const rest = [...new Set(pieces(card))].filter((t) => t !== title && t !== company && t.length > 2 && t.length <= 70 && !noise.test(t));
    rows.push([ref, title.slice(0, 90), company.slice(0, 40), rest.join(' · ').slice(0, 130)].join(' | '));
  }
  const parts = [''];
  for (const r of rows) {
    if (parts.at(-1).length + r.length > PART) parts.push('');
    parts.push(`${parts.pop()}${r}\n`);
  }
  window.veyroCards = (n) => parts[n - 1] ?? '';
  window.veyroText = (n, sel = S.detail ?? 'main') => clean((document.querySelector(sel) ?? document.body).innerText).slice((n - 1) * PART, n * PART);
  return `${rows.length} cards, ${parts.length} part${parts.length > 1 ? 's' : ''}: veyroCards(1..${parts.length})`;
}
/* c8 ignore stop */

/** The script to run on a board's results page, or null when the connector doesn't describe its cards. */
export function cardScript(spec) {
  if (!spec) return null;
  const { date, url, ...page } = spec; // these two are used here, not in the page
  return `(${readCardsInPage.toString().replace(/\s*\/\/ .*$/gm, '').replace(/\n\s*/g, ' ')})(${JSON.stringify(page)}, ${PART})`;
}

const REF = /^[\w./:%~+,-]+$/;

/** A card's own address. */
export function cardUrl(spec, ref, home) {
  if (/^https:\/\/\S+$/.test(ref)) return ref; // boards without a card script give the whole address
  if (!REF.test(ref)) throw new Error(`"${ref}" is not a job reference`);
  return spec?.url ? spec.url.replace('{ref}', encodeURIComponent(ref)) : new URL(ref, home).href;
}

/** The posting date some boards put in the job id: HR091226143513 -> 2026-12-09. */
export function cardDate(spec, ref) {
  const g = spec?.date && new RegExp(spec.date).exec(ref)?.groups;
  if (!g) return null;
  const iso = `20${g.y}-${g.m}-${g.d}`;
  return Number.isNaN(Date.parse(iso)) || Date.parse(iso) > Date.now() + 86_400_000 ? null : iso;
}
