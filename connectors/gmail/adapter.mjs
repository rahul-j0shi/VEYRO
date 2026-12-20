import { claimOutreach, confirmOutreach, channelOf } from '../../src/domain/outreach/index.mjs';
import { loadMe } from '../../src/domain/profile/index.mjs';
import { buildMessage, send, saveDraft, credentials } from '../../src/libs/platform-mail/index.mjs';

function attachmentFor(db, variantId, fullName) {
  if (!variantId) return null;
  const v = db.prepare('SELECT label, content_pdf FROM resume_variants WHERE id = ?').get(variantId);
  if (!v?.content_pdf) throw new Error('the chosen resume variant has no PDF: run "veyro resume build"');
  const base = `${fullName.replace(/\s+/g, '-')}-Resume-${v.label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}`;
  return { filename: `${base}.pdf`, content: Buffer.from(v.content_pdf) };
}

// One outreach row -> one email (resume attached when the row picks one). A follow-up
// replies in the original thread. Sending goes through the outreach gates (claim/confirm).
async function deliver({ db, outreachId, draftOnly = false }) {
  const row = db.prepare('SELECT * FROM outreach WHERE id = ?').get(Number(outreachId));
  if (!row) throw new Error(`no outreach ${outreachId}`);
  if (channelOf(row.kind) !== 'email') throw new Error(`outreach ${row.id} is a ${row.kind}, not an email`);
  const creds = credentials();
  const me = loadMe();
  const attachment = attachmentFor(db, row.resume_variant_id, me.identity.full_name);
  // A follow-up replies in the original thread.
  const parent = row.parent_id ? db.prepare('SELECT subject, provider_ref FROM outreach WHERE id = ?').get(row.parent_id) : null;
  const message = buildMessage({
    from: creds.user, fromName: me.identity.full_name, to: row.target_address,
    subject: parent ? `Re: ${parent.subject.replace(/^Re:\s*/i, '')}` : row.subject,
    text: row.body_md, attachment,
    inReplyTo: parent?.provider_ref?.startsWith('<') ? parent.provider_ref : undefined,
  });

  if (draftOnly) {
    if (row.status !== 'drafted') throw new Error(`outreach ${row.id} is ${row.status}`);
    const ref = await saveDraft(message, creds);
    db.prepare('UPDATE outreach SET provider_ref = ?, attachment_name = ? WHERE id = ?').run(ref, attachment?.filename ?? null, row.id);
    return { ok: true, id: row.id, status: 'drafted', gmail: ref, attachment: attachment?.filename ?? null };
  }

  const c = claimOutreach(db, row.id);
  if (!c.ok) return c;
  try {
    const messageId = await send(message, creds);
    return { ok: true, ...confirmOutreach(db, row.id, { status: 'sent', provider_ref: messageId, attachment_name: attachment?.filename }), attachment: attachment?.filename ?? null };
  } catch (err) {
    confirmOutreach(db, row.id, { status: 'failed', error: String(err.message ?? err) });
    return { ok: false, reasons: [`send failed: ${err.message ?? err}`] };
  }
}

export default {
  // input: { db, outreachId }: save the message to Gmail drafts, unsent
  draft: (input) => deliver({ ...input, draftOnly: true }),
  // input: { db, outreachId }: send it now, through the outreach gates
  send: (input) => deliver({ ...input, draftOnly: false }),
};
