import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/hirist.md';

export default defineConnector({
  id: 'hirist',
  label: 'Hirist',
  requiresLogin: true,
  loginUrl: 'https://www.hirist.tech',
  loginCheckUrl: 'https://www.hirist.tech/profile', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
