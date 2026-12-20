// A resume variant (cv.md format + YAML front matter) -> career-ops's HTML CV payload.
// Deterministic: no model writes the payload, so a resume costs zero tokens.
import { load as loadYaml } from 'js-yaml';

const strip = (s) => s.replace(/\*\*/g, '').trim();

export function splitFrontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return m ? { meta: loadYaml(m[1]) ?? {}, body: m[2] } : { meta: {}, body: text };
}

// "## Heading" blocks -> { heading: lines[] }
function sections(body) {
  const out = {};
  let current = '_head';
  for (const line of body.split('\n')) {
    const h = line.match(/^## (.+)$/);
    if (h) current = h[1].trim().toLowerCase();
    else (out[current] ??= []).push(line);
  }
  return out;
}

const bullets = (lines) => lines.filter((l) => /^- /.test(l)).map((l) => strip(l.slice(2)));

// "### Name" blocks inside a section
function entries(lines) {
  const out = [];
  let cur = null;
  for (const line of lines ?? []) {
    const h = line.match(/^### (.+)$/);
    if (h) out.push((cur = { heading: h[1].trim(), lines: [] }));
    else if (cur) cur.lines.push(line);
  }
  return out;
}

// "linkedin.com/in/x" -> { url: "https://linkedin.com/in/x", display: "linkedin.com/in/x" }
function link(value) {
  if (!value) return null;
  const display = value.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return { url: `https://${display}`, display };
}

function candidate(head, meta) {
  const name = head.find((l) => /^# /.test(l))?.replace(/^# (CV\s*-+\s*)?/, '').trim();
  const field = (label) => head.map((l) => l.match(new RegExp(`^\\*\\*${label}:\\*\\*\\s*(.+)$`, 'i'))?.[1]).find(Boolean)?.trim() ?? '';
  return {
    name,
    title: meta.title ?? '',
    email: field('Email'),
    phone: field('Phone'),
    linkedin: link(field('LinkedIn')),
    github: link(field('GitHub')),
    portfolio: link(field('Portfolio')),
    location: field('Location'),
  };
}

function experience(lines) {
  return entries(lines).map((e) => {
    const [company, location] = e.heading.split(/\s+[—–-]\s+/);
    const text = e.lines.map((l) => l.trim()).filter(Boolean);
    const role = strip(text.find((l) => /^\*\*.+\*\*$/.test(l)) ?? '');
    const dates = text.find((l) => !l.startsWith('-') && !/^\*\*/.test(l)) ?? '';
    return { company: company.trim(), location: location?.trim() ?? '', role, dates, bullets: bullets(e.lines) };
  });
}

// ### Name (domain-or-label)
// **URL:** / **Badge:** / **Tech:** lines, an optional description paragraph, bullets.
// The HTML template renders one description per project; bullets are joined
// into it when no description is given.
function projects(lines) {
  return entries(lines).map((e) => {
    const m = e.heading.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const name = (m ? m[1] : e.heading).trim();
    const paren = m?.[2]?.trim();
    const isUrl = paren && /\.[a-z]{2,}/i.test(paren);
    const field = (label) => e.lines.map((l) => l.match(new RegExp(`^\\*\\*${label}:\\*\\*\\s*(.+)$`, 'i'))?.[1]).find(Boolean)?.trim();
    const description = e.lines.map((l) => l.trim()).filter((l) => l && !l.startsWith('-') && !/^\*\*\w+:\*\*/.test(l)).join(' ');
    const url = field('URL') ?? (isUrl ? paren : '');
    return {
      name,
      url: url ? `https://${url.replace(/^https?:\/\//, '')}` : '',
      badge: field('Badge') ?? (paren && !isUrl ? paren : ''),
      description: strip(description),
      tech: field('Tech') ?? '',
      bullets: bullets(e.lines),
    };
  });
}

function education(lines) {
  return bullets(lines).map((b) => {
    const m = b.match(/^(.*?\)|[^,]+),\s*(.*?)\s*\(([^)]*)\)\s*$/);
    return m ? { title: m[1].trim(), org: m[2].trim(), year: m[3].trim() } : { title: b };
  });
}

function skills(lines) {
  return (lines ?? []).map((l) => l.match(/^- \*\*(.+?):\*\*\s*(.+)$/)).filter(Boolean)
    .map((m) => ({ category: m[1].trim(), items: m[2].split(/,\s*/).map((s) => s.trim()).filter(Boolean) }));
}

export function variantToPayload(text) {
  const { meta, body } = splitFrontMatter(text);
  const s = sections(body);
  const find = (...names) => names.map((n) => s[n]).find(Boolean) ?? [];
  const summary = find('professional summary', 'summary').map((l) => l.trim()).filter(Boolean).join(' ');
  return {
    meta,
    payload: {
      candidate: candidate(s._head ?? [], meta),
      summary,
      experience: experience(find('work experience', 'experience', 'professional experience')),
      projects: projects(find('projects')),
      education: education(find('education')),
      skills: skills(find('technical skills', 'skills')),
    },
  };
}
