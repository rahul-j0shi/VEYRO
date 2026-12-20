import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/hackajob.md';

export default defineConnector({
  id: 'hackajob',
  label: 'hackajob',
  requiresLogin: true,
  loginUrl: 'https://hackajob.com', // rebranded as Archer (2026-12)
  loginCheckUrl: 'https://user.hackajob.com/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
