'use server';

import { revalidatePath } from 'next/cache';
import { veyro } from '@/lib/cli';

export async function stopAll(formData: FormData) {
  const reason = String(formData.get('reason') || 'stopped from the UI');
  await veyro('stop', reason);
  revalidatePath('/');
}

export async function resumeAll() {
  await veyro('go');
  revalidatePath('/');
}

const LIFECYCLE = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded'];

export async function setStatus(formData: FormData) {
  const id = String(formData.get('id'));
  const status = String(formData.get('status'));
  const note = String(formData.get('note') || '');
  if (!/^\d+$/.test(id) || !LIFECYCLE.includes(status)) throw new Error('bad status update');
  await veyro('set-status', id, status, ...(note ? [note] : []));
  revalidatePath(`/applications/${id}`);
  revalidatePath('/applications');
}
