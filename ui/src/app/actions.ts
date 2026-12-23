'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { veyro, veyroJson } from '@/lib/cli';
import { statusLabel } from '@/lib/labels';
import { forgetLoginBoards } from '@/lib/waiting';

// Run a CLI write, then come back to the page with ?ok=... or ?error=... (shown by <Flash>).
async function act(form: FormData, fn: () => Promise<string | void>, to?: (msg: string, back: string) => string) {
  const back = String(form.get('back') || '/');
  const safeBack = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  let target: string;
  try {
    const msg = (await fn()) || 'Saved';
    target = to ? to(msg, safeBack) : withParam(safeBack, 'ok', msg);
  } catch (e) {
    target = withParam(safeBack, 'error', (e as Error).message.split('\n')[0].slice(0, 300));
  }
  revalidatePath('/', 'layout');
  redirect(target);
}

function withParam(path: string, key: string, value: string) {
  const [p, q = ''] = path.split('?');
  const params = new URLSearchParams(q);
  params.delete('ok');
  params.delete('error');
  params.set(key, value);
  return `${p}?${params}`;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

// ---- kill switch ----
export async function stopAll(form: FormData) {
  await act(form, async () => {
    await veyro(['stop', str(form, 'reason') || 'stopped from the UI']);
    return 'Stopped: nothing will be submitted or sent until you resume';
  });
}
export async function resumeAll(form: FormData) {
  await act(form, async () => {
    await veyro(['go']);
    return 'Resumed';
  });
}

// ---- applications ----
const LIFECYCLE = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded'];
export async function setStatus(form: FormData) {
  await act(form, async () => {
    const id = str(form, 'id');
    const status = str(form, 'status');
    if (!/^\d+$/.test(id) || !LIFECYCLE.includes(status)) throw new Error('bad status update');
    const note = str(form, 'note');
    await veyro(['set-status', id, status, ...(note ? [note] : [])]);
    return `Status set to ${statusLabel(status)}`;
  });
}

// ---- runs ----
// The CLI checks boards against the active connectors; this only keeps the shape sane.
const BOARD_ID = /^[a-z0-9-]+$/;
export async function startRun(form: FormData) {
  const pipeline = str(form, 'pipeline');
  let params: Record<string, unknown> = {};
  if (pipeline === 'find') {
    params = { triage: form.get('triage') === 'on', offline: form.get('offline') === 'on', ...(str(form, 'connector') ? { connector: str(form, 'connector') } : {}) };
  } else if (pipeline === 'apply') {
    params = {
      boards: form.getAll('boards').map(String).filter((b) => BOARD_ID.test(b)),
      cap: Number(str(form, 'cap') || 10),
      dryRun: form.get('dryRun') === 'on',
      model: str(form, 'model') || 'sonnet',
    };
  } else if (pipeline === 'reachout') {
    params = { mode: str(form, 'mode') === 'draft' ? 'draft' : 'send', model: str(form, 'model') || 'sonnet' };
  }
  const preset = str(form, 'presetName');
  await act(form, async () => {
    if (preset) await veyroJson(['presets', 'save', preset, pipeline, JSON.stringify(params)]);
    const r = await veyroJson<{ run: number }>(['agent', 'start', pipeline, JSON.stringify(params)]);
    return String(r.run);
  }, (run) => (/^\d+$/.test(run) ? `/runs/${run}` : '/runs'));
}

export async function startPreset(form: FormData) {
  await act(form, async () => {
    const r = await veyroJson<{ run: number }>(['presets', 'run', str(form, 'name')]);
    return String(r.run);
  }, (run) => (/^\d+$/.test(run) ? `/runs/${run}` : '/runs'));
}

export async function deletePreset(form: FormData) {
  await act(form, async () => {
    await veyroJson(['presets', 'delete', str(form, 'name')]);
    return 'Preset deleted';
  });
}

export async function stopRun(form: FormData) {
  await act(form, async () => {
    await veyro(['agent', 'stop', str(form, 'run')]);
    return 'Run stopped';
  });
}

export async function pauseRun(form: FormData) {
  await act(form, async () => {
    await veyro(['agent', 'pause', str(form, 'run')]);
    return 'Pausing after the current step';
  });
}

export async function resumeRun(form: FormData) {
  await act(form, async () => {
    const r = await veyroJson<{ run: number }>(['agent', 'resume', str(form, 'run')]);
    return String(r.run);
  }, (run) => (/^\d+$/.test(run) ? `/runs/${run}` : '/runs'));
}

// ---- prompts, questions, profile gaps ----
export async function answerPrompt(form: FormData) {
  await act(form, async () => {
    const status = str(form, 'status');
    const answer = str(form, 'answer');
    const body = status ? { status } : { answer };
    await veyro(['answer', str(form, 'id'), JSON.stringify(body)]);
    if (str(form, 'kind') === 'approval') return status === 'done' ? 'Allowed' : 'Said no';
    return status === 'skipped' ? 'Skipped' : 'Sent to the run';
  });
}

export async function answerQuestion(form: FormData) {
  await act(form, async () => {
    await veyro(['questions', 'answer', str(form, 'id'), str(form, 'answer')]);
    return 'Added to the answer bank';
  });
}

// Every stored job is judged again after a change to what you want.
async function rescreen() {
  const { band, titles, screened } = await veyroJson<{ band: { out: number; back: number }; titles: { out: number; back: number }; screened: { DROP: number } }>(['screen']);
  const back = band.back + Math.max(0, titles.back - screened.DROP);
  return `Your jobs were screened again: ${band.out + titles.out} left the queue, ${back} came back`;
}

export async function setProfileValue(form: FormData) {
  await act(form, async () => {
    const path = str(form, 'path');
    if (!/^[a-z0-9_.]+$/i.test(path)) throw new Error('bad field');
    await veyro(['profile', 'set', path, str(form, 'value')]);
    if (path.startsWith('targets.')) {
      return rescreen();
    }
    return `Saved ${path}`;
  });
}

// Several fields at once: inputs named "v:<dotted.path>"; empty ones are left as they are, and
// a field whose "o:<dotted.path>" original is unchanged is skipped (each save is one CLI call).
export async function setProfileValues(form: FormData) {
  await act(form, async () => {
    let saved = 0;
    let targetsChanged = false;
    const band = (end: string) => form.has(`v:targets.experience_band.${end}`) ? Number(str(form, `v:targets.experience_band.${end}`)) : NaN;
    if (band('min') > band('max')) throw new Error('The experience band starts above where it ends: "from" must be the smaller number');
    for (const [key, raw] of form.entries()) {
      if (!key.startsWith('v:')) continue;
      const path = key.slice(2);
      const value = String(raw).trim();
      if (!value) continue;
      if (form.has(`o:${path}`) && String(form.get(`o:${path}`)).trim() === value) continue;
      if (!/^[a-z0-9_.]+$/i.test(path)) throw new Error(`bad field ${path}`);
      await veyro(['profile', 'set', path, value]).catch((e: Error) => {
        throw new Error(saved ? `${e.message}. The ${saved === 1 ? 'field' : `${saved} fields`} before it ${saved === 1 ? 'was' : 'were'} saved` : e.message);
      });
      if (path.startsWith('targets.')) targetsChanged = true;
      saved++;
    }
    if (!saved) throw new Error('Nothing changed');
    const msg = `Saved ${saved} field${saved === 1 ? '' : 's'} to your profile`;
    if (!targetsChanged) return msg;
    return `${msg}. ${await rescreen()}`;
  });
}

export async function writeProfileFile(form: FormData) {
  await act(form, async () => {
    const file = str(form, 'file');
    const r = await veyroJson<{ written: string; built?: { ats: number } }>(['profile', 'write', file], String(form.get('content') ?? ''));
    return r.built ? `Saved and rebuilt ${file} (ATS ${r.built.ats}/100)` : `Saved ${file}`;
  });
}

// ---- connectors on / off ----
export async function switchConnector(form: FormData) {
  const id = str(form, 'connector');
  const to = str(form, 'to');
  if (!/^[a-z0-9-]+$/.test(id) || !['on', 'off', 'default'].includes(to)) throw new Error('bad switch');
  await act(form, async () => {
    await veyroJson(['connectors', to, id]);
    forgetLoginBoards();
    return to === 'on' ? `Turned ${id} on` : to === 'off' ? `Turned ${id} off` : `${id} is back to its default`;
  });
}

// ---- per-board flows ----
const FLOW_PART = /^[a-z0-9][a-z0-9-]*$/;
export async function saveFlow(form: FormData) {
  const id = str(form, 'connector');
  const flow = str(form, 'flow');
  if (!FLOW_PART.test(id) || !FLOW_PART.test(flow)) throw new Error('bad flow');
  await act(form, async () => {
    await veyroJson(['flows', 'set', id, flow], String(form.get('content') ?? ''));
    return 'Saved your version: runs use it from now on';
  });
}

export async function resetFlow(form: FormData) {
  const id = str(form, 'connector');
  const flow = str(form, 'flow');
  if (!FLOW_PART.test(id) || !FLOW_PART.test(flow)) throw new Error('bad flow');
  await act(form, async () => {
    await veyroJson(['flows', 'reset', id, flow]);
    return 'Back to the default';
  });
}

// ---- budgets ----
// Inputs "b|<key>|<scope>" with their original value in "o|<key>|<scope>"; only changes are saved.
// scope: 'global' or 'all boards' (no flag), a channel (--channel), else a board (--board).
const CHANNELS = ['email', 'linkedin_invite', 'linkedin_dm'];
export async function saveBudgets(form: FormData) {
  await act(form, async () => {
    let saved = 0;
    for (const [name, raw] of form.entries()) {
      if (!name.startsWith('b|')) continue;
      const [, key, scope] = name.split('|');
      const value = String(raw).trim();
      if (value === String(form.get(`o|${key}|${scope}`) ?? '')) continue;
      if (!/^[a-z.-]+$/.test(key) || !/^[a-z0-9_ -]+$/.test(scope)) throw new Error(`bad budget ${key}`);
      const flag = scope === 'global' || scope === 'all boards' ? [] : CHANNELS.includes(scope) ? ['--channel', scope] : ['--board', scope];
      await veyro(['budgets', 'set', key, value, ...flag]);
      saved++;
    }
    return saved ? `Saved ${saved} budget${saved === 1 ? '' : 's'}` : 'Nothing changed';
  });
}

export async function checkChrome(form: FormData) {
  await act(form, async () => {
    const r = await veyroJson<{ checks: { id: string; ok: boolean; detail: string; fix: string | null }[] }>(['doctor', '--chrome', '--force']);
    const ext = r.checks.find((c) => c.id === 'extension');
    if (!ext) throw new Error('Claude Code is not installed, so the extension could not be checked');
    if (!ext.ok) throw new Error(`Claude in Chrome extension: ${ext.detail}. ${ext.fix ?? ''}`);
    return `Claude in Chrome extension: ${ext.detail}`;
  });
}

// ---- sign-in checklist ----
export async function markSignedIn(form: FormData) {
  await act(form, async () => {
    await veyro(['login', 'set', str(form, 'board'), 'in', 'marked in the UI']);
    return `${str(form, 'label') || str(form, 'board')}: marked signed in. The run checks again when it opens the board.`;
  });
}

export async function markSignedOut(form: FormData) {
  await act(form, async () => {
    await veyro(['login', 'set', str(form, 'board'), 'out', 'marked in the UI']);
    return `${str(form, 'label') || str(form, 'board')}: marked signed out; Scan & Apply leaves it out`;
  });
}

// Starts a short Haiku run that checks each board's signed-in page in Chrome; watch it on Runs.
export async function checkSignIns(form: FormData) {
  await act(form, async () => {
    const r = await veyroJson<{ run: number }>(['login', 'check', ...form.getAll('board').map(String).filter(Boolean)]);
    return String(r.run);
  }, (id, back) => (/^\d+$/.test(id) ? `/runs/${id}` : withParam(back, 'error', id)));
}

// ---- outreach ----
export async function draftOutreach(form: FormData) {
  await act(form, async () => {
    const body: Record<string, string> = { body: String(form.get('body') ?? '') };
    if (str(form, 'subject')) body.subject = str(form, 'subject');
    if (str(form, 'resume')) body.resume = str(form, 'resume');
    await veyro(['outreach', 'draft', str(form, 'id'), JSON.stringify(body)]);
    return 'Draft saved';
  });
}

export async function sendOutreach(form: FormData) {
  await act(form, async () => {
    const draft = str(form, 'mode') === 'draft';
    const r = await veyroJson<{ ok: boolean; status?: string; reasons?: string[]; attachment?: string }>(
      ['email', 'send', str(form, 'id'), ...(draft ? ['--draft'] : [])]).catch((e: Error) => { throw e; });
    if (!r.ok) throw new Error(r.reasons?.join('; ') ?? 'not sent');
    return draft ? `Saved as a Gmail draft${r.attachment ? ` with ${r.attachment}` : ''}` : `Sent${r.attachment ? ` with ${r.attachment}` : ''}`;
  });
}
