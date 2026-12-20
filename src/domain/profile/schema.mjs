// The profile, organised for filling in: sections in a sensible order, a plain label and
// hint per field, and which fields first-time setup asks for. me.yml stays the store;
// this only describes it. Fields not listed here still show, with a label made from the key.
//
//   ASK  = needed and unknown: flows skip what needs it and ask once
//   null = optional and unknown: left blank on forms

export const SECTIONS = Object.freeze([
  { id: 'identity', title: 'Basics', about: 'Your name and personal details, as application forms ask for them.' },
  { id: 'contact', title: 'Contact', about: 'How employers reach you, and your public profiles.' },
  { id: 'location', title: 'Location', about: 'Where you live and where you would work.' },
  { id: 'work_authorization', title: 'Work authorisation', about: 'Where you can work without sponsorship.' },
  { id: 'experience', title: 'Experience', about: 'Your jobs. Total experience is computed from the start date.' },
  { id: 'education', title: 'Education', about: 'Degrees and school results, for forms that ask.' },
  { id: 'compensation', title: 'Compensation', about: 'Current and expected pay. The minimum filters out roles below it.' },
  { id: 'notice', title: 'Notice period', about: 'How soon you can join.' },
  { id: 'availability', title: 'Availability', about: 'Kinds of work, shifts and travel you are open to.' },
  { id: 'declarations', title: 'Declarations', about: 'Yes / no questions many forms ask.' },
  { id: 'self_assessment', title: 'Self-assessment', about: 'Ratings and years some forms ask you to state.' },
  { id: 'targets', title: 'What you want', about: 'Roles to search for and the experience band to stay inside.' },
  { id: 'skills', title: 'Skills', about: 'What you work with, and years per skill for forms that ask.' },
]);

// label, hint, and setup: true for the essentials `veyro profile init` asks first.
export const FIELDS = Object.freeze({
  'identity.full_name': { label: 'Full name', setup: true },
  'identity.first_name': { label: 'First name', setup: true },
  'identity.last_name': { label: 'Last name', setup: true },
  'identity.preferred_name': { label: 'Preferred name' },
  'identity.headline': { label: 'Headline', hint: 'e.g. Backend Engineer' },
  'identity.date_of_birth': { label: 'Date of birth', hint: 'YYYY-MM-DD' },
  'identity.nationality': { label: 'Nationality' },
  'identity.languages_known': { label: 'Languages you know', hint: 'e.g. English (fluent), Hindi (native)' },
  'contact.email': { label: 'Email', setup: true },
  'contact.phone': { label: 'Phone', hint: 'with country code', setup: true },
  'contact.phone_digits': { label: 'Phone, digits only', hint: 'for forms that reject +' },
  'contact.country_code': { label: 'Country code', hint: 'e.g. +91' },
  'contact.whatsapp': { label: 'WhatsApp number', hint: 'same as your phone, or another number' },
  'contact.linkedin': { label: 'LinkedIn URL', setup: true },
  'contact.github': { label: 'GitHub URL' },
  'contact.portfolio': { label: 'Portfolio URL' },
  'location.city': { label: 'City', setup: true },
  'location.state': { label: 'State / region' },
  'location.country': { label: 'Country', setup: true },
  'location.postal_code': { label: 'Postal / PIN code' },
  'location.address_line_1': { label: 'Street address (line 1)', hint: 'only for forms that require it' },
  'location.permanent_address_same_as_current': { label: 'Permanent address same as current?', hint: 'yes / no' },
  'location.timezone': { label: 'Time zone', hint: 'e.g. Asia/Kolkata' },
  'location.open_to': { label: 'Open to', hint: 'locations and work modes, in one line' },
  'location.willing_to_relocate': { label: 'Willing to relocate?', hint: 'true / false' },
  'work_authorization.has_passport': { label: 'Do you have a passport?', hint: 'yes / no (the number is never stored)' },
  'work_authorization.needs_sponsorship_outside_india': { label: 'Need sponsorship abroad?', hint: 'true / false' },
  'experience.full_time_start': { label: 'Full-time experience starts', hint: 'YYYY-MM-DD, your first full-time job', setup: true },
  'experience.current_employer': { label: 'Current employer', setup: true },
  'experience.current_title': { label: 'Current title', setup: true },
  'experience.current_start': { label: 'Started current job', hint: 'YYYY-MM-DD' },
  'experience.career_gap': { label: 'Career gap', hint: 'None, or what and when' },
  'education.highest': { label: 'Highest degree', setup: true },
  'education.active_backlogs': { label: 'Any active backlogs?', hint: 'yes / no' },
  'compensation.currency': { label: 'Currency' },
  'compensation.current_ctc_lpa': { label: 'Current CTC (LPA)' },
  'compensation.current_fixed_lpa': { label: 'Current fixed CTC (LPA)' },
  'compensation.current_variable_lpa': { label: 'Current variable / bonus (LPA)', hint: '0 if none' },
  'compensation.minimum_lpa': { label: 'Minimum you would take (LPA)', hint: 'roles that pay less are skipped', setup: true },
  'compensation.expected_lpa': { label: 'Expected (LPA)', setup: true },
  'compensation.expected_confirmed': { label: 'Expected CTC for forms', hint: 'yes to use the expected figure, or another number' },
  'compensation.offers_in_hand': { label: 'Offers in hand?', hint: 'no, or "yes: <CTC>"' },
  'notice.contractual_days': { label: 'Notice period (days)', setup: true },
  'notice.earliest_join_if_bought_out': { label: 'Earliest join if notice is bought out', hint: 'e.g. 2 weeks' },
  'availability.contract_or_c2h_ok': { label: 'Open to contract / contract-to-hire?', hint: 'yes / no' },
  'availability.shifts_ok': { label: 'Shifts you can work', hint: 'e.g. day; rotational ok; no nights' },
  'availability.travel_percent_ok': { label: 'Travel you are ok with (%)', hint: 'e.g. 25' },
  'availability.secure_remote_setup': { label: 'Private space + reliable internet for remote work?', hint: 'yes / no' },
  'availability.own_laptop': { label: 'Own laptop for work?', hint: 'yes / no' },
  'declarations.background_check_ok': { label: 'OK with a background check?', hint: 'yes / no' },
  'declarations.non_compete_or_bond': { label: 'Any non-compete or service bond?', hint: 'no, or what it is' },
  'declarations.international_assignments': { label: 'Worked on international / onsite assignments?', hint: 'no, or where' },
  'declarations.relatives_at_companies_default': { label: 'Usual answer to "relatives or friends working here?"', hint: 'usually no' },
  'self_assessment.english_1_10': { label: 'English, 1-10' },
  'self_assessment.ai_tools_usage': { label: 'How much you use AI coding tools at work' },
  'self_assessment.ai_tools_years': { label: 'Years using AI coding tools' },
  'self_assessment.ai_ml_genai_years': { label: 'Years building AI / LLM features' },
  'self_assessment.design_patterns': { label: 'Design patterns you have implemented' },
  'self_assessment.dsa_1_10': { label: 'Data structures & algorithms, 1-10' },
  'self_assessment.system_design_1_10': { label: 'System design, 1-10' },
  'targets.experience_band.min': { label: 'Experience band: from (years)', setup: true },
  'targets.experience_band.max': { label: 'Experience band: to (years)', setup: true },
});

const human = (s) => String(s).replace(/_/g, ' ').replace(/\b(\d+) (\d+)\b/, '$1-$2');

/** A label and hint for any dotted path, listed or not. */
export function fieldInfo(path) {
  const known = FIELDS[path];
  if (known) return { label: known.label, hint: known.hint ?? null, setup: Boolean(known.setup) };
  const parts = path.split('.');
  if (parts[0] === 'skills' && parts[1] === 'years') return { label: `Years of ${human(parts[2])}`, hint: 'never more than your total experience', setup: false };
  if (parts[0] === 'education' && parts[1] === 'degrees') {
    const hints = { score: 'CGPA ("8.1 / 10") or percentage', board: 'CBSE / ICSE / state board', university: 'the degree-awarding university' };
    return { label: `${human(parts[2]).replace(/^class /, 'Class ')}: ${human(parts[3])}`, hint: hints[parts[3]] ?? null, setup: false };
  }
  if (parts[0] === 'experience' && parts[1] === 'employment') return { label: `${human(parts[2])}: ${human(parts.at(-1))}`, hint: parts.at(-1) === 'legal_name' ? 'the payroll entity on your offer letter / payslip' : null, setup: false };
  return { label: human(parts.at(-1) ?? path).replace(/^./, (c) => c.toUpperCase()), hint: null, setup: false };
}

/** The section a path belongs to (its top-level key). */
export const sectionOf = (path) => SECTIONS.find((s) => s.id === path.split('.')[0]) ?? { id: path.split('.')[0], title: human(path.split('.')[0]), about: '' };

function leaves(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj ?? {})) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...leaves(v, path));
    else out.push([path, v]);
  }
  return out;
}

const stateOf = (v) => (v === 'ASK' ? 'ask' : v === null || v === undefined || v === '' ? 'empty' : 'filled');

/**
 * me.yml, described section by section: every leaf with its label, hint, value and state,
 * and a progress count per section. Lists (skills, cities) are shown but edited in me.yml.
 */
export function describeProfile(me) {
  const bySection = new Map(SECTIONS.map((s) => [s.id, { ...s, fields: [] }]));
  for (const [path, value] of leaves(me)) {
    if (['computed', 'ask', 'eeo_and_sensitive'].includes(path.split('.')[0])) continue;
    const s = sectionOf(path);
    if (!bySection.has(s.id)) bySection.set(s.id, { ...s, fields: [] });
    const info = fieldInfo(path);
    bySection.get(s.id).fields.push({ path, ...info, value: Array.isArray(value) ? value : value === 'ASK' ? null : value, list: Array.isArray(value), state: Array.isArray(value) ? (value.length ? 'filled' : 'empty') : stateOf(value) });
  }
  const sections = [...bySection.values()].filter((s) => s.fields.length).map((s) => ({
    ...s,
    filled: s.fields.filter((f) => f.state === 'filled').length,
    ask: s.fields.filter((f) => f.state === 'ask').length,
    total: s.fields.length,
  }));
  return {
    sections,
    ask: sections.flatMap((s) => s.fields.filter((f) => f.state === 'ask').map((f) => f.path)),
    setup: sections.flatMap((s) => s.fields.filter((f) => f.setup && f.state !== 'filled').map((f) => f.path)),
  };
}
