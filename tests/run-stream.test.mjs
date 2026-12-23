import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseStreamLine, initialState, describeTool } from '../src/pipelines/run-stream.mjs';

const lines = readFileSync(new URL('./fixtures/stream-apply.jsonl', import.meta.url), 'utf8').trim().split('\n');

function parseAll(ls) {
  let state = initialState();
  const events = [];
  for (const l of ls) {
    const r = parseStreamLine(l, state);
    state = r.state;
    events.push(...r.events);
  }
  return { events, state };
}

test('a stream-json run becomes plain run events and a final state', () => {
  const { events, state } = parseAll(lines);
  assert.equal(state.sessionId, 's-1');
  assert.equal(state.chrome, 'connected');
  assert.equal(state.turns, 7);
  assert.equal(state.ended, true);
  assert.equal(state.isError, false);
  assert.ok(Math.abs(state.costUsd - 0.4213) < 1e-9);
  const texts = events.map((e) => `${e.level}: ${e.text}`);
  assert.deepEqual(texts, [
    'info: Claude Code started (claude-sonnet-5-5)',
    'progress: Checking the Naukri sign-in first.',
    'tool: Chrome: navigate https://www.naukri.com/mnjuser/homepage',
    'tool: ran: node bin/veyro.mjs claim --board naukri --url https://example.com/job/1',
    'warn: A step failed: cap reached for naukri',
    'warn: Claude API overloaded: retrying (attempt 1/10)',
    'progress: Applied to 0 jobs: the Naukri cap is reached.',
    'done: Claude Code finished · $0.42 · 7 turns',
  ]);
});

test('a run without Claude in Chrome says so in the state', () => {
  const { state } = parseAll(['{"type":"system","subtype":"init","session_id":"s","mcp_servers":[]}']);
  assert.equal(state.chrome, 'absent');
  const r = parseStreamLine('{"type":"system","subtype":"init","mcp_servers":[{"name":"claude-in-chrome","status":"failed"}]}');
  assert.equal(r.state.chrome, 'failed');
});

test('an error result is reported as an error, with its kind', () => {
  const r = parseStreamLine('{"type":"result","subtype":"error_max_turns","is_error":true,"num_turns":40,"total_cost_usd":1.5}');
  assert.equal(r.state.isError, true);
  assert.deepEqual(r.events, [{ level: 'error', text: 'Claude Code stopped: error max turns · $1.50 · 40 turns' }]);
});

test('denials are collected and non-JSON lines are kept as info', () => {
  const r = parseStreamLine('{"type":"system","subtype":"permission_denied","tool_name":"Bash","tool_input":{"command":"rm -rf /"}}');
  assert.deepEqual(r.state.denials, ['Bash']);
  assert.equal(r.events[0].text, 'Not allowed: ran: rm -rf /');
  assert.deepEqual(parseStreamLine('Warning: something').events, [{ level: 'info', text: 'Warning: something' }]);
});

test('the final report is logged once, not again from the result event', () => {
  const report = '**Run 7: done.** Applied to 2 jobs.';
  const { events } = parseAll([
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: report }] } }),
    JSON.stringify({ type: 'result', subtype: 'success', result: report, num_turns: 3 }),
  ]);
  assert.equal(events.filter((e) => e.text === report).length, 1);
  assert.equal(events.at(-1).level, 'done');
});

test('subagent steps are indented and their text is not logged', () => {
  const r = parseStreamLine('{"type":"assistant","parent_tool_use_id":"a1","message":{"content":[{"type":"text","text":"inner"},{"type":"tool_use","name":"Read","input":{"file_path":"x.md"}}]}}');
  assert.deepEqual(r.events, [{ level: 'tool', text: '  read x.md' }]);
  assert.equal(describeTool('Skill', { skill: 'veyro-apply' }), 'used the veyro-apply skill');
});
