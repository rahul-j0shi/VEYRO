// One researched core per company, rendered for each published address.
// The reader decides the opening: a person gets their name, a team inbox gets "{Company} team",
// and an inbox that isn't for hiring (legal@, privacy@, ...) is told so up front and asked to forward.
// Every fact in the core comes from the company's own pages, the JD, and Rahul's cv.md / article digest.

const OFF_ROUTE = /^(report|bugreport|legal|privacy|dpo|gdpr|billing|security|press|media|mediainquiries|abuse|compliance|notices|webmaster|postmaster|noreply|no-reply|donotreply|support|care|help|service|customerservice|complaint|complaints|returns|orders|partners|partnerships|investors|ir|sales|marketing|feedback|newsletter|community|accounts|finance|payroll|trust|safety|moderation|ayuda|ajuda|soporte|atencion|atendimento|suporte|contato|reclamos|reclamacoes)([._+-].*)?$/i;
const HIRING = /^(careers|career|jobs|hiring|talent|recruit|recruiting|recruitment|people|hr|apply)([._+-].*)?$/i;
const NOT_A_NAME = /^(contact|hello|hi|hey|info|team|founders|admin|office|ops|tech|dev|engineering|eng|mail|enquiries|inquiries|questions|general|service|complaint|complaints|bugreport)([._+-].*)?$/i;

// inboxes like customerprivacy@, privacyappeals@, arbitration-opt-out@, contato-brasil@ aren't for hiring either
const OFF_ROUTE_ANY = /privacy|legal|security|support|billing|abuse|compliance|accessibility|arbitration|opt-?out|unsubscribe|dpo|gdpr|^pr$|complain|bugreport|contato|ayuda|ajuda|soporte|suporte/i;

export function recipientKind(email, kind) {
  const local = email.split('@')[0];
  if (OFF_ROUTE.test(local) || OFF_ROUTE_ANY.test(local)) return 'off_route';
  if (HIRING.test(local)) return 'hiring';
  return kind === 'person' && !NOT_A_NAME.test(local) ? 'person' : 'team';
}

// A first name only when the evidence gives one: a named commit author / profile, a YC founder
// whose first name is the mailbox, or a mailbox that is itself a plain first name (ketaki@).
export function firstName(contact, founders = []) {
  const local = contact.email.split('@')[0].toLowerCase();
  const pn = (contact.person_name || '').trim();
  const fromName = pn.split(/\s+/)[0];
  // a single hyphenated/lowercase token (a GitHub handle like "dora-trm", not a real name) isn't
  // trusted even when it's sitting in person_name; require a genuine "Firstname Lastname" shape
  const looksLikeName = /^[A-Z][a-zA-Z'-]{1,20}\s+[A-Z][a-zA-Z'.-]{1,20}/.test(pn);
  if (looksLikeName && !NOT_A_NAME.test(fromName)) return cap(fromName);
  // a founder's first name, or their full name run together (arthurbenjamin@)
  const f = founders.find((x) => x.name && [x.name.split(/\s+/)[0], x.name.replace(/[^a-z]/gi, '')].some((n) => n.toLowerCase() === local));
  if (f) return f.name.split(/\s+/)[0];
  if (/^[a-z]{3,12}$/.test(local) && !NOT_A_NAME.test(local)) return cap(local);
  // first.last@ gives the first name
  const dotted = local.match(/^([a-z]{3,12})[._]([a-z]{2,20})$/);
  if (dotted && !NOT_A_NAME.test(dotted[1])) return cap(dotted[1]);
  return null;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

const WINS = [
  ['first customer', 'a subscription platform taken to its first customer'],
  // (a win already told in the email's top isn't repeated in the context line)
  ['24+ projects', 'data pipelines for 24+ projects at ~12M events/day'],
  ['20+ tenants', 'a Bedrock agent live for 20+ tenants'],
  ['100+ GB', '100+ GB of dead data cut'],
];
const SIDE = `Stuff I build on my own:
- Tailspin, a live system design simulator (6 weeks, 367 commits): https://tailspin.rjoshi.fyi
- Shale, a storage engine from scratch in Java (crash recovery, lock-free reads, 161 tests): https://github.com/rahul-j0shi/shale
  Interactive walkthrough: https://rabbit-hole.rjoshi.fyi/shale/`;
const FEEDBACK = 'The feedback I keep getting: "Rahul can fix any problem, even when information is sparse." Vague roadmap? I pick up whatever hat is missing, no handholding.';
const SIGN = 'Rahul\nrjoshi.fyi · github.com/rahul-j0shi';

// core: { role, hook, open, believe?, done, bring: [..], gap?, new_domain?, logistics }
// attached: whether the email carries a resume PDF
export function renderCold(core, company, contact, founders = [], { attached = true } = {}) {
  const kind = recipientKind(contact.email, contact.kind);
  const name = kind === 'person' ? firstName(contact, founders) : null;
  // sid@ for founder Siddhant counts as the founder
  const isFounder = name && founders.some((f) => f.name?.split(/\s+/)[0].toLowerCase().startsWith(name.toLowerCase()));
  const local = contact.email.split('@')[0];

  const greet = kind === 'person' ? (name ? `Hey ${name},` : 'Hi there,')
    : kind === 'hiring' ? `Hey ${company} hiring team,` : `Hey ${company} team,`;
  const parts = [greet];
  if (kind === 'off_route') parts.push(`Quick one: I know ${local}@ isn't where hiring happens. I'm trying every address ${company} publishes, so if this could reach whoever hires engineers, that'd mean a lot.`);
  parts.push(core.open);
  if (core.believe) parts.push(`What I believe: ${core.believe}`);
  parts.push(core.done);
  parts.push(['What I\'d bring:', ...core.bring.map((b) => `- ${b}`), ...(core.gap ? [`- Straight up: ${core.gap}`] : [])].join('\n'));
  parts.push((core.new_domain ? `I haven't worked in ${core.new_domain}, but what I bring is how I think. ` : '') + FEEDBACK);
  const used = [core.open, core.done, ...core.bring].join(' ');
  const rest = WINS.filter(([k]) => !used.includes(k)).map(([, w]) => w);
  parts.push('Quick context: 2+ yrs at Enveu (media-tech SaaS) across backend, data and AI'
    + (rest.length ? `: ${rest.slice(0, -1).join(', ')}${rest.length > 1 ? ' and ' : ''}${rest.at(-1)}.` : '.'));
  parts.push(SIDE);
  const ask = kind === 'person' && !isFounder ? 'Worth a 15-min chat? If hiring isn\'t on your desk, a forward to whoever owns it would mean a lot.' : 'Worth a 15-min chat?';
  // portfolio-first pitches (no matching role) go without a PDF and offer it instead
  parts.push(`${core.logistics}. ${attached ? 'Resume attached.' : 'Happy to send my resume if it helps.'} ${ask}`);
  parts.push(SIGN);

  const subject = `${kind === 'off_route' ? 'Please forward: ' : ''}${core.role} · ${core.hook}`;
  return { subject, body: parts.join('\n\n'), target_name: name ? `${contact.person_name || name}` : `${company} (${local}@)`, recipient: kind };
}
