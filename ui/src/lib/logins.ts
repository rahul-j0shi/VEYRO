import { veyroJson } from './cli';

export type Login = { id: string; label: string; loginUrl: string | null; state: 'in' | 'out' | 'unknown'; detail: string; at: string | null; by: string | null };

// Sign-in state for every board that needs one, keyed by board id.
export async function getLogins(): Promise<Record<string, Login>> {
  const rows = await veyroJson<Login[]>(['login', 'status']);
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}
