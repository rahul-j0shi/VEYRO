import { defineConnector, agent } from '../../core/connector.mjs';

const playbook = '.claude/skills/veyro-apply/boards/nextraise.md';

export default defineConnector({
  id: 'nextraise',
  label: 'NextRaise (list only)',
  requiresLogin: true,
  loginUrl: 'https://nextraise.ai/jobs',
  resumeMode: 'none',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
});
