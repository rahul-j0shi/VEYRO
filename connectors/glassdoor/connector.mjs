import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/glassdoor.md';

export default defineConnector({
  id: 'glassdoor',
  label: 'Glassdoor India',
  requiresLogin: true,
  loginUrl: 'https://www.glassdoor.co.in/Job/index.htm',
  loginCheckUrl: 'https://www.glassdoor.co.in/member/profile/index.htm', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
