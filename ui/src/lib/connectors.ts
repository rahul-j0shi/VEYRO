import { cache } from 'react';
import { veyroJson } from './cli';

// What `veyro connectors --json` prints: every source, from its descriptor.
export type Connector = {
  id: string;
  label: string;
  kind: 'board' | 'ats' | 'directory' | 'channel';
  status: 'stable' | 'beta';
  state: 'active' | 'inactive' | 'off' | 'failed';
  reason: string | null;
  source: 'switch' | 'config' | 'default' | null;
  terms: { automation: 'allowed' | 'unclear' | 'forbidden'; source: string | null; checked: string | null; note: string };
  enabledByDefault: boolean;
  resumeMode: string;
  requiresLogin: boolean;
  loginUrl: string | null;
  loginCheckUrl: string | null;
  steps: Record<string, string>;
  playbooks: Record<string, string>;
};

/** Every connector, once per request. `--all` includes inactive and turned-off ones. */
export const getConnectors = cache(async (): Promise<Connector[]> => veyroJson<Connector[]>(['connectors', '--json', '--all']));

/** Sources a run can search or apply on: active, not an outreach channel. */
export async function runnableBoards() {
  return (await getConnectors()).filter((c) => c.state === 'active' && c.kind !== 'channel' && (c.steps.find || c.steps.apply));
}

export type ProfileField = { path: string; label: string; hint: string | null; setup: boolean; value: unknown; list: boolean; state: 'filled' | 'ask' | 'empty' };
export type ProfileSection = { id: string; title: string; about: string; fields: ProfileField[]; filled: number; ask: number; total: number };
export type ProfileSchema = { sections: ProfileSection[]; ask: string[]; setup: string[] };

/** me.yml described section by section (`veyro profile schema`). */
export const getProfileSchema = cache(async () => veyroJson<ProfileSchema>(['profile', 'schema']));
