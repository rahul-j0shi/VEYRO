import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/foundit.md';

export default defineConnector({
  id: 'foundit',
  label: 'Foundit (ex-Monster India)',
  requiresLogin: true,
  loginUrl: 'https://www.foundit.in',
  loginCheckUrl: 'https://www.foundit.in/seeker/dashboard', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
