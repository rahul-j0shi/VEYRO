import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/linkedin-jobs.md';

export default defineConnector({
  id: 'linkedin',
  label: 'LinkedIn (Easy Apply, connection notes, DMs)',
  requiresLogin: true,
  loginUrl: 'https://www.linkedin.com/jobs',
  loginCheckUrl: 'https://www.linkedin.com/feed/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
  reachout: agent({ playbook: '.claude/skills/veyro-reachout/linkedin.md', actor: 'claude-in-chrome' }),
});
