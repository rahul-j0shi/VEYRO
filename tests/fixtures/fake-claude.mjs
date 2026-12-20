#!/usr/bin/env node
// Stands in for `claude` in tests: records its arguments and environment, then prints a
// recorded stream-json run (tests/fixtures/stream-apply.jsonl), or whatever FAKE_CLAUDE_STREAM names.
import { readFileSync, writeFileSync } from 'node:fs';
const out = process.env.FAKE_CLAUDE_RECORD;
if (out) writeFileSync(out, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env) }));
const file = process.env.FAKE_CLAUDE_STREAM ?? new URL('./stream-apply.jsonl', import.meta.url);
for (const line of readFileSync(file, 'utf8').trim().split('\n')) process.stdout.write(`${line}\n`);
