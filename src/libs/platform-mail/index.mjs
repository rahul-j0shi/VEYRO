// Gmail over SMTP (send) and IMAP (drafts, replies) with an app password.
// The resume PDF is attached straight from the DB: no browser, no file picker.
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { ImapFlow } from 'imapflow';

export function credentials(env = process.env) {
  const user = env.GMAIL_USER?.trim();
  const pass = env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!user || !pass) {
    throw new Error('Gmail is not set up: put GMAIL_USER and GMAIL_APP_PASSWORD in .env (see .env.example)');
  }
  return { user, pass };
}

export function buildMessage({ from, fromName, to, subject, text, attachment, inReplyTo }) {
  return {
    ...(inReplyTo ? { inReplyTo, references: [inReplyTo] } : {}),
    from: fromName ? { name: fromName, address: from } : from,
    to,
    subject,
    text,
    attachments: attachment ? [{ filename: attachment.filename, content: attachment.content, contentType: 'application/pdf' }] : [],
  };
}

// A failure while connecting (flaky network, DNS) happened before any data went out, so retrying can't
// send a duplicate. Anything later (auth, a Gmail limit, a rejected recipient) is returned as is.
const PRE_SEND = /EHOSTUNREACH|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/;
// (a timeout mid-DATA is not retried: Gmail may have the message; that send is reported as failed for a manual check)

export async function send(message, creds = credentials(), { tries = 3, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  // a stalled connection (a dropping hotspot) fails within a minute instead of nodemailer's 10-minute default
  const transport = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: creds,
    connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000 });
  for (let attempt = 1; ; attempt++) {
    try {
      const info = await transport.sendMail(message);
      if (info.rejected?.length) throw new Error(`rejected: ${info.rejected.join(', ')}`);
      return info.messageId;
    } catch (err) {
      const preSend = err.command === 'CONN' || PRE_SEND.test(`${err.code} ${err.message}`) && !err.responseCode;
      if (!preSend || attempt >= tries) throw err;
      await wait(5000 * attempt);
    }
  }
}

function imap(creds) {
  return new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: creds, logger: false });
}

// A real Gmail draft, attachment included, for the user to open and send themselves.
export async function saveDraft(message, creds = credentials()) {
  const raw = await new MailComposer(message).compile().build();
  const client = imap(creds);
  await client.connect();
  try {
    const box = (await client.list()).find((b) => b.specialUse === '\\Drafts')?.path ?? '[Gmail]/Drafts';
    const res = await client.append(box, raw, ['\\Draft', '\\Seen']);
    return `draft:${box}:${res?.uid ?? ''}`;
  } finally {
    await client.logout();
  }
}

// Messages in the inbox from any of `addresses` since `since` (Date).
export async function findReplies(addresses, since, creds = credentials()) {
  if (!addresses.length) return [];
  const wanted = new Set(addresses.map((a) => a.toLowerCase()));
  const client = imap(creds);
  await client.connect();
  const out = [];
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      for await (const msg of client.fetch({ since }, { envelope: true })) {
        const from = msg.envelope?.from?.[0]?.address?.toLowerCase();
        if (from && wanted.has(from)) out.push({ from, subject: msg.envelope.subject, date: msg.envelope.date });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout();
  }
  return out;
}

// Delivery failures ("Address not found") since `since`, from every folder that can hold them:
// the inbox, All Mail and Trash (a cleared bounce stays in Trash for 30 days).
// Each notice names the failed address in X-Failed-Recipients.
export async function findBounces(since, creds = credentials()) {
  const client = imap(creds);
  await client.connect();
  const out = new Map();
  try {
    const boxes = (await client.list()).filter((b) => b.path === 'INBOX' || ['\\All', '\\Trash'].includes(b.specialUse));
    for (const box of boxes) {
      const lock = await client.getMailboxLock(box.path);
      try {
        const uids = await client.search({ since, from: 'mailer-daemon' }, { uid: true });
        if (!uids?.length) continue;
        for await (const msg of client.fetch(uids, { envelope: true, headers: ['x-failed-recipients'], source: false }, { uid: true })) {
          const h = msg.headers?.toString() ?? '';
          const failed = (h.match(/x-failed-recipients:\s*([^\r\n]+)/i)?.[1] ?? '').split(',').map((a) => a.trim().toLowerCase()).filter(Boolean);
          for (const a of failed) if (!out.has(a)) out.set(a, { address: a, subject: msg.envelope?.subject ?? '', date: msg.envelope?.date ?? null, folder: box.path });
        }
      } finally {
        lock.release();
      }
    }
  } finally {
    await client.logout();
  }
  return [...out.values()];
}

/**
 * Kernel plugin: provides the "mail" service only when Gmail credentials are set, so the
 * connectors that inject it (gmail) stay inactive, with a clear reason, until they are.
 * The service holds the address only; the password is read from the environment at send time.
 */
export const mailPlugin = Object.freeze({
  name: 'platform-mail',
  apply(ctx) {
    const user = process.env.GMAIL_USER?.trim();
    const pass = process.env.GMAIL_APP_PASSWORD?.trim();
    if (user && pass) ctx.set('mail', Object.freeze({ provider: 'gmail', user }));
  },
});

/** Why "mail" is missing, in words the user can act on. */
export const MAIL_MISSING = 'Gmail is not set up: put GMAIL_USER and GMAIL_APP_PASSWORD in .env (see .env.example)';
