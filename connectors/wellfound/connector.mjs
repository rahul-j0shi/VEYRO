import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/wellfound.md';

export default defineConnector({
  id: 'wellfound',
  label: 'Wellfound',
  requiresLogin: true,
  loginUrl: 'https://wellfound.com',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
