import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/google-jobs.md';

export default defineConnector({
  id: 'google-jobs',
  label: 'Google Jobs (list only)',
  requiresLogin: false,
  loginUrl: 'https://www.google.com/search?q=software+engineer+jobs&ibp=htl;jobs',
  resumeMode: 'none',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
});
