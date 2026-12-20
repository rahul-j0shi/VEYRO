import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/shine.md';

export default defineConnector({
  id: 'shine',
  label: 'Shine',
  requiresLogin: true,
  loginUrl: 'https://www.shine.com',
  loginCheckUrl: 'https://www.shine.com/myshine/home/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
