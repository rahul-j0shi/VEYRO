import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/wellfound.md';

export default defineConnector({
  id: 'wellfound',
  label: 'Wellfound',
  requiresLogin: true,
  loginUrl: 'https://wellfound.com',
  loginCheckUrl: 'https://wellfound.com/jobs', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
