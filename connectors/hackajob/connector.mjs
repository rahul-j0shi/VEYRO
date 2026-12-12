import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/hackajob.md';

export default defineConnector({
  id: 'hackajob',
  label: 'hackajob',
  requiresLogin: true,
  loginUrl: 'https://user.hackajob.com',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
