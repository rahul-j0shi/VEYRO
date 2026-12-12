import { veyroJson } from './cli';
import { one } from './db';

export type Check = { id: string; label: string; ok: boolean; level: 'ok' | 'warn' | 'error'; detail: string; fix: string | null };

// Fast checks (no model call) plus the last Chrome-extension probe, if any.
export async function doctorChecks(): Promise<{ ok: boolean; checks: Check[]; chrome: { ok: boolean; detail: string; at: string } | null }> {
  const r = await veyroJson<{ ok: boolean; checks: Check[] }>(['doctor']);
  const cached = one<{ value: string }>(`SELECT value FROM settings WHERE key = 'doctor:chrome'`);
  return { ...r, chrome: cached ? JSON.parse(cached.value) : null };
}
