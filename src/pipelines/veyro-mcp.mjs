#!/usr/bin/env node
// VEYRO's MCP server for one headless run. Claude Code starts it (--mcp-config) with VEYRO_RUN set.
//   approve  the permission prompt tool: allow / deny / ask you in the Inbox and wait
//   ask      a question or an action for you, in the Inbox; waits for your answer
//   log      one line of progress on the run's page
// It gets the run id and the database path, and no credential of any kind.
import { setTimeout as sleep } from 'node:timers/promises';
import { openDb } from '../db/index.mjs';
import { loadConfig } from '../config/index.mjs';
import { createServer } from '../libs/platform-mcp/index.mjs';
import { decide, requestApproval, approvalState } from '../domain/approvals/index.mjs';
import { ask, getPrompt, expirePrompt, logEvent } from '../domain/inbox/index.mjs';

/** Wait until a prompt leaves 'waiting', or time out (then it's expired). */
export async function waitFor(db, id, { timeoutMs, pollMs = 1000, pause = sleep } = {}) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const p = getPrompt(db, id);
    if (!p) return { status: 'expired' };
    if (p.status !== 'waiting') return p;
    if (Date.now() >= until) {
      expirePrompt(db, id);
      return { ...p, status: 'expired' };
    }
    await pause(pollMs);
  }
}

export function veyroTools(db, runId, { timeoutMs, sites = [], pollMs } = {}) {
  return [
    {
      name: 'approve',
      description: 'Permission prompt tool for VEYRO runs. Called by Claude Code, not by the model.',
      inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name'] },
      async handler(args) {
        const input = args.input ?? {};
        const d = decide(db, runId, { tool_name: args.tool_name, input }, { sites });
        if (d.behavior === 'allow') return JSON.stringify({ behavior: 'allow', updatedInput: input });
        if (d.behavior === 'deny') {
          logEvent(db, runId, 'warn', d.message);
          return JSON.stringify({ behavior: 'deny', message: d.message });
        }
        const id = requestApproval(db, runId, { ...d.prompt, tool: args.tool_name, input });
        const p = await waitFor(db, id, { timeoutMs, pollMs });
        if (approvalState(db, id) === 'done' || p.status === 'done') return JSON.stringify({ behavior: 'allow', updatedInput: input });
        const message = p.status === 'expired' ? 'Nobody answered in time, so the answer is no. Skip this step.' : 'The user said no. Skip this step.';
        logEvent(db, runId, 'warn', message);
        return JSON.stringify({ behavior: 'deny', message });
      },
    },
    {
      name: 'ask',
      description: 'Ask the user something in the VEYRO Inbox and wait. kind "question" wants a typed answer; kind "action" wants them to do something (sign in, solve a CAPTCHA) and press Done. Returns the answer, "done", or "skipped" (skip that item).',
      inputSchema: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['question', 'action'] },
          text: { type: 'string' },
          connector: { type: 'string' },
          url: { type: 'string' },
          save_to: { type: 'string', description: '"bank" or "me:<dotted.path>" to keep the answer in the profile' },
        },
        required: ['kind', 'text'],
      },
      async handler(args) {
        const id = ask(db, { run: runId, kind: args.kind, text: args.text, connector: args.connector ?? null, url: args.url ?? null, save_to: args.save_to ?? null });
        const p = await waitFor(db, id, { timeoutMs, pollMs });
        if (p.status === 'answered') return p.answer;
        if (p.status === 'done') return 'done';
        return 'skipped';
      },
    },
    {
      name: 'log',
      description: 'Report one line of progress to the run page in the VEYRO UI.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      handler(args) {
        logEvent(db, runId, 'progress', String(args.text ?? '').slice(0, 1000));
        return 'ok';
      },
    },
  ];
}

// Started by Claude Code: node src/pipelines/veyro-mcp.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const runId = Number(process.env.VEYRO_RUN);
  const db = openDb();
  const run = db.prepare('SELECT params_json FROM runs WHERE id = ?').get(runId);
  const sites = JSON.parse(run?.params_json ?? '{}').sites ?? [];
  const timeoutMs = loadConfig().runs['approval-timeout-minutes'] * 60_000;
  createServer({ name: 'veyro', version: '1.0.0', tools: veyroTools(db, runId, { timeoutMs, sites }) }).listen();
}
