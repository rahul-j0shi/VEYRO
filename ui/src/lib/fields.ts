// Plain-English labels and hints for profile fields, by dotted path in me.yml.
const LABELS: Record<string, [string, string?]> = {
  'identity.date_of_birth': ['Date of birth', 'YYYY-MM-DD'],
  'identity.languages_known': ['Languages you know', 'e.g. English (fluent), Hindi (native)'],
  'contact.whatsapp': ['WhatsApp number', 'same as your phone, or another number'],
  'location.postal_code': ['PIN code'],
  'location.address_line_1': ['Street address (line 1)'],
  'location.permanent_address_same_as_current': ['Permanent address same as current?', 'yes / no'],
  'work_authorization.has_passport': ['Do you have a passport?', 'yes / no (the number is never stored)'],
  'experience.employment.enveu.legal_name': ["Enveu's legal / payroll name", 'as on your offer letter or payslip'],
  'education.active_backlogs': ['Any active backlogs?', 'yes / no'],
  'compensation.current_fixed_lpa': ['Current fixed CTC (LPA)'],
  'compensation.current_variable_lpa': ['Current variable / bonus (LPA)', '0 if none'],
  'compensation.expected_confirmed': ['Expected CTC for forms', 'yes to keep 20 LPA, or the number you want'],
  'compensation.offers_in_hand': ['Offers in hand?', 'no, or "yes: <CTC>"'],
  'notice.earliest_join_if_bought_out': ['Earliest you can join if notice is bought out', 'e.g. 2 weeks'],
  'availability.contract_or_c2h_ok': ['Open to contract / contract-to-hire roles?', 'yes / no'],
  'availability.shifts_ok': ['Shifts you can work', 'e.g. day; rotational ok; no nights'],
  'availability.travel_percent_ok': ['Travel you are ok with (%)', 'e.g. 25'],
  'availability.secure_remote_setup': ['Private space + reliable internet for remote work?', 'yes / no'],
  'availability.own_laptop': ['Own laptop for work?', 'yes / no'],
  'declarations.background_check_ok': ['OK with a background check?', 'yes / no'],
  'declarations.non_compete_or_bond': ['Any non-compete or service bond?', 'no, or what it is'],
  'declarations.international_assignments': ['Worked on international / onsite assignments?', 'no, or where'],
  'declarations.relatives_at_companies_default': ['Usual answer to "relatives or friends working here?"', 'usually no'],
  'self_assessment.english_1_10': ['English, 1-10'],
  'self_assessment.ai_tools_usage': ['How much you use AI coding tools at work', 'e.g. daily: Claude Code, Copilot'],
  'self_assessment.ai_tools_years': ['Years using AI coding tools'],
  'self_assessment.ai_ml_genai_years': ['Years building AI / LLM / GenAI features'],
  'self_assessment.design_patterns': ['Design patterns you have implemented', 'e.g. Strategy, Factory, Observer'],
  'self_assessment.dsa_1_10': ['Data structures & algorithms, 1-10'],
  'self_assessment.system_design_1_10': ['System design, 1-10'],
};

const SECTION: Record<string, string> = {
  identity: 'Personal', contact: 'Contact', location: 'Address', work_authorization: 'Work authorization',
  experience: 'Employment', education: 'Education', compensation: 'Compensation', notice: 'Notice period',
  availability: 'Availability', declarations: 'Declarations', self_assessment: 'Self-assessment',
  skills: 'Years per skill', targets: 'Targets',
};

const human = (s: string) => s.replace(/_/g, ' ').replace(/\b(\d+) (\d+)\b/, '$1-$2');

export function fieldLabel(path: string): { label: string; hint?: string } {
  const hit = LABELS[path];
  if (hit) return { label: hit[0], hint: hit[1] };
  const parts = path.split('.');
  if (parts[0] === 'skills' && parts[1] === 'years') return { label: `Years of ${human(parts[2]).replace('llm genai', 'LLM / GenAI')}`, hint: 'never more than your total experience' };
  if (parts[0] === 'education' && parts[1] === 'degrees') {
    const which: Record<string, string> = { mca: 'MCA', bca: 'BCA', class_12: 'Class 12', class_10: 'Class 10' };
    const hints: Record<string, string> = { score: 'CGPA ("8.1 / 10") or percentage', board: 'CBSE / ICSE / state board', university: 'the degree-awarding university' };
    return { label: `${which[parts[2]] ?? human(parts[2])}: ${human(parts[3])}`, hint: hints[parts[3]] };
  }
  return { label: human(parts.at(-1) ?? path) };
}

// "education.degrees.mca.score" -> "Education"; skills.years.* -> "Years per skill"
export function fieldGroup(path: string): string {
  const [top, sub] = path.split('.');
  if (top === 'skills' && sub === 'years') return SECTION.skills;
  return SECTION[top] ?? human(top);
}
