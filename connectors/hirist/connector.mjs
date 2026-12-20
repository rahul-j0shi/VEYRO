import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/hirist.md';

export default defineConnector({
  id: 'hirist',
  label: 'Hirist',
  requiresLogin: true,
  loginUrl: 'https://www.hirist.com',
  loginCheckUrl: 'https://www.hirist.com/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
