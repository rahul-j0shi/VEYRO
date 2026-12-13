'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { veyro, veyroJson } from '@/lib/cli';

// Run a CLI write, then come back to the page with ?ok=... or ?error=... (shown by <Flash>).
async function act(form: FormData, fn: () => Promise<string | void>, to?: (msg: string) => string) {
  const back = String(form.get('back') || '/');
  const safeBack = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  let target: string;
  try {
    const msg = (await fn()) || 'Saved';
    target = to ? to(msg) : withParam(safeBack, 'ok', msg);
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
    return `Status set to ${status}`;
  });
}

// ---- runs ----
const BOARDS = ['naukri', 'linkedin', 'instahyre', 'wellfound', 'yc', 'foundit', 'indeed', 'glassdoor', 'hirist', 'hackajob', 'cutshort', 'shine', 'uplers', 'arc', 'ats', 'google-jobs'];
export async function startRun(form: FormData) {
  const pipeline = str(form, 'pipeline');
  let params: Record<string, unknown> = {};
  if (pipeline === 'find') {
    params = { triage: form.get('triage') === 'on', offline: form.get('offline') === 'on', ...(str(form, 'connector') ? { connector: str(form, 'connector') } : {}) };
  } else if (pipeline === 'apply') {
    params = {
      boards: form.getAll('boards').map(String).filter((b) => BOARDS.includes(b)),
      cap: Number(str(form, 'cap') || 10),
      dryRun: form.get('dryRun') === 'on',
      model: str(form, 'model') || 'sonnet',
    };
  } else if (pipeline === 'reachout') {
    params = { mode: str(form, 'mode') === 'draft' ? 'draft' : 'send', model: str(form, 'model') || 'sonnet' };
  }
  await act(form, async () => {
    const r = await veyroJson<{ run: number }>(['agent', 'start', pipeline, JSON.stringify(params)]);
    return String(r.run);
  }, (run) => (/^\d+$/.test(run) ? `/runs/${run}` : '/runs'));
}

export async function stopRun(form: FormData) {
  await act(form, async () => {
    await veyro(['agent', 'stop', str(form, 'run')]);
    return 'Run stopped';
  });
}

// ---- prompts, questions, profile gaps ----
export async function answerPrompt(form: FormData) {
  await act(form, async () => {
    const status = str(form, 'status');
    const answer = str(form, 'answer');
    const body = status ? { status } : { answer };
    await veyro(['answer', str(form, 'id'), JSON.stringify(body)]);
    return status === 'skipped' ? 'Skipped' : 'Sent to the run';
  });
}

export async function answerQuestion(form: FormData) {
  await act(form, async () => {
    await veyro(['questions', 'answer', str(form, 'id'), str(form, 'answer')]);
    return 'Added to the answer bank';
  });
}

export async function setProfileValue(form: FormData) {
  await act(form, async () => {
    const path = str(form, 'path');
    if (!/^[a-z0-9_.]+$/i.test(path)) throw new Error('bad field');
    await veyro(['profile', 'set', path, str(form, 'value')]);
    if (path.startsWith('targets.experience_band')) {
      const r = await veyroJson<{ band: string; out: number; back: number }>(['screen']);
      return `Band is now ${r.band}: ${r.out} roles left the queue, ${r.back} came back`;
    }
    return `Saved ${path}`;
  });
}

// Several fields at once: inputs named "v:<dotted.path>"; empty ones are left as they are.
export async function setProfileValues(form: FormData) {
  await act(form, async () => {
    let saved = 0;
    for (const [key, raw] of form.entries()) {
      if (!key.startsWith('v:')) continue;
      const path = key.slice(2);
      const value = String(raw).trim();
      if (!value) continue;
      if (!/^[a-z0-9_.]+$/i.test(path)) throw new Error(`bad field ${path}`);
      await veyro(['profile', 'set', path, value]);
      saved++;
    }
    if (!saved) throw new Error('Nothing filled in');
    return `Saved ${saved} field${saved === 1 ? '' : 's'} to your profile`;
  });
}

export async function writeProfileFile(form: FormData) {
  await act(form, async () => {
    const file = str(form, 'file');
    const r = await veyroJson<{ written: string; built?: { ats: number } }>(['profile', 'write', file], String(form.get('content') ?? ''));
    return r.built ? `Saved and rebuilt ${file} (ATS ${r.built.ats}/100)` : `Saved ${file}`;
  });
}

// ---- settings ----
const SETTING = /^(cap_per_day|min_gap_seconds)(:[a-z_]+)?$/;
export async function saveSettings(form: FormData) {
  await act(form, async () => {
    for (const [key, raw] of form.entries()) {
      if (!SETTING.test(key)) continue;
      const v = String(raw).trim();
      if (v === '') await veyro(['unset', key]);
      else if (/^\d+$/.test(v)) await veyro(['set', key, v]);
      else throw new Error(`${key} must be a whole number`);
    }
    return 'Settings saved';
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
    await veyro(['login', 'set', str(form, 'board'), 'in', 'marked by Rahul in the UI']);
    return `${str(form, 'label') || str(form, 'board')}: marked signed in. The run checks again when it opens the board.`;
  });
}

export async function markSignedOut(form: FormData) {
  await act(form, async () => {
    await veyro(['login', 'set', str(form, 'board'), 'out', 'marked by Rahul in the UI']);
    return `${str(form, 'label') || str(form, 'board')}: marked signed out; Scan & Apply leaves it out`;
  });
}

// One short Haiku session opens each board's signed-in page in Chrome (a minute or two for all of them).
export async function checkSignIns(form: FormData) {
  await act(form, async () => {
    const boards = form.getAll('board').map(String).filter(Boolean);
    const r = await veyroJson<{ error?: string; results: Record<string, { state: string }> }>(['login', 'check', ...boards], undefined, 900_000);
    if (r.error) throw new Error(`Sign-in check failed: ${r.error}`);
    const by = (st: string) => Object.entries(r.results).filter(([, v]) => v.state === st).map(([k]) => k);
    const parts = [['signed in', by('in')], ['signed out', by('out')], ['unclear', by('unknown')]] as const;
    return parts.filter(([, l]) => l.length).map(([k, l]) => `${k}: ${l.join(', ')}`).join(' · ') || 'No boards checked';
  });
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
