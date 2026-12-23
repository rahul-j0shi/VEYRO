import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
export default {
  agentRules: false, // don't write an AGENTS.md into ui/ on every dev start; the repo has its own CLAUDE.md
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
};
