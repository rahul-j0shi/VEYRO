import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/uplers.md';

export default defineConnector({
  id: 'uplers',
  label: 'Uplers (remote, India talent)',
  requiresLogin: true,
  loginUrl: 'https://platform.uplers.com/talent/joinus', // talent.uplers.com now redirects to the employer site
  loginCheckUrl: 'https://platform.uplers.com/talent/joinus', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
