import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/uplers.md';

export default defineConnector({
  id: 'uplers',
  label: 'Uplers (remote, India talent)',
  requiresLogin: true,
  loginUrl: 'https://talent.uplers.com',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
