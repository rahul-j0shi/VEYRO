import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/cutshort.md';

export default defineConnector({
  id: 'cutshort',
  label: 'Cutshort',
  requiresLogin: true,
  loginUrl: 'https://cutshort.io/profile/all-jobs',
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
