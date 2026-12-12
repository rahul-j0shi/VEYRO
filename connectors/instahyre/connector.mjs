import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/instahyre.md';

export default defineConnector({
  id: 'instahyre',
  label: 'Instahyre',
  requiresLogin: true,
  loginUrl: 'https://www.instahyre.com/candidate/opportunities/',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
