import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/naukri.md';

export default defineConnector({
  id: 'naukri',
  label: 'Naukri',
  requiresLogin: true,
  loginUrl: 'https://www.naukri.com',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
