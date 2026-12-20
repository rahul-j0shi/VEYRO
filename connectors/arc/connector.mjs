import { defineConnector, agent } from '../../src/connectors/define.mjs';

const playbook = '.claude/skills/veyro-apply/boards/arc.md';

export default defineConnector({
  id: 'arc',
  label: 'Arc.dev (remote)',
  requiresLogin: true,
  loginUrl: 'https://arc.dev/remote-jobs',
  loginCheckUrl: 'https://arc.dev/', // opens only when signed in
  resumeMode: 'profile',
  find: agent({ playbook, actor: 'claude-in-chrome' }),
  apply: agent({ playbook, actor: 'claude-in-chrome' }),
});
