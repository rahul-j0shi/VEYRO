import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/cutshort.md';

export default defineConnector({
  id: 'cutshort',
  label: 'Cutshort',
  requiresLogin: true,
  loginUrl: 'https://cutshort.io/profile/all-jobs',
  loginCheckUrl: 'https://cutshort.io/profile/all-jobs', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
