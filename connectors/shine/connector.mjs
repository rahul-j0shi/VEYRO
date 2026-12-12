import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/shine.md';

export default defineConnector({
  id: 'shine',
  label: 'Shine',
  requiresLogin: true,
  loginUrl: 'https://www.shine.com',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
