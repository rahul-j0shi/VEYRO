import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/indeed.md';

export default defineConnector({
  id: 'indeed',
  label: 'Indeed India',
  requiresLogin: true,
  loginUrl: 'https://in.indeed.com',
  loginCheckUrl: 'https://myjobs.indeed.com/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
