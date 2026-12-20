import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/naukri.md';

export default defineConnector({
  id: 'naukri',
  label: 'Naukri',
  requiresLogin: true,
  loginUrl: 'https://www.naukri.com',
  loginCheckUrl: 'https://www.naukri.com/mnjuser/homepage', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
