// Ask a domain's mail server whether a mailbox exists, without sending anything:
// connect to its MX on port 25, EHLO, MAIL FROM, RCPT TO <address>, QUIT.
//   250/251 -> 'ok'    the server accepts that mailbox
//   550-553 with 5.1.x / "no such user" -> 'bad'   the mailbox doesn't exist (what a bounce would have said)
//   else    -> 'unknown' (greylisting, a blocked port, a timeout)
// A random address on the same domain is asked too: if the server accepts it, the domain is a
// catch-all and an 'ok' proves nothing ('catch_all').
import net from 'node:net';
import { promises as dns } from 'node:dns';

function smtp(host, { timeout = 12000 } = {}) {
  const sock = net.connect(25, host);
  sock.setTimeout(timeout);
  let buf = '';
  const waiters = [];
  const fail = (err) => { while (waiters.length) waiters.shift().reject(err); };
  sock.on('data', (d) => {
    buf += d.toString();
    // a reply is complete at a line "NNN text" (a space after the code, not a dash)
    for (let m; (m = buf.match(/^(\d{3}) .*\r?\n/m)); ) {
      const end = buf.indexOf(m[0]) + m[0].length;
      const reply = buf.slice(0, end);
      buf = buf.slice(end);
      waiters.shift()?.resolve({ code: Number(m[1]), text: reply.trim().slice(0, 200) });
    }
  });
  sock.on('timeout', () => { fail(new Error('timeout')); sock.destroy(); });
  sock.on('error', fail);
  const next = () => new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  return {
    greeting: next(),
    cmd: (line) => { const p = next(); sock.write(line + '\r\n'); return p; },
    close: () => { try { sock.write('QUIT\r\n'); } catch {} sock.end(); },
  };
}

// addresses: all on `domain`. Returns Map(address -> { verdict, code, text }).
export async function verifyDomain(domain, addresses, { from, helo = 'localhost' } = {}) {
  const out = new Map();
  let mx;
  try {
    mx = (await dns.resolveMx(domain)).sort((a, b) => a.priority - b.priority)[0]?.exchange;
  } catch {}
  if (!mx) {
    for (const a of addresses) out.set(a, { verdict: 'bad', code: null, text: `${domain} has no MX record: it receives no email` });
    return out;
  }
  const s = smtp(mx);
  try {
    const g = await s.greeting;
    if (g.code !== 220) throw new Error(`greeting ${g.text}`);
    await s.cmd(`EHLO ${helo}`);
    const mf = await s.cmd(`MAIL FROM:<${from}>`);
    if (mf.code !== 250) throw new Error(`MAIL FROM refused: ${mf.text}`);
    const probe = `veyro-check-${Math.random().toString(36).slice(2, 10)}@${domain}`;
    const p = await s.cmd(`RCPT TO:<${probe}>`);
    const catchAll = p.code === 250 || p.code === 251;
    for (const a of addresses) {
      const r = await s.cmd(`RCPT TO:<${a}>`);
      // only "no such mailbox" (5.1.x) counts as bad; a policy refusal (5.7.x: our IP on a blocklist) says nothing about the address
      const noSuchUser = r.code >= 550 && r.code <= 553 && /\b5\.1\.\d|does not exist|no such user|user unknown|unknown user|recipient not found|invalid recipient/i.test(r.text);
      const verdict = noSuchUser ? 'bad' : (r.code === 250 || r.code === 251) ? (catchAll ? 'catch_all' : 'ok') : 'unknown';
      out.set(a, { verdict, code: r.code, text: r.text });
    }
  } catch (err) {
    for (const a of addresses) if (!out.has(a)) out.set(a, { verdict: 'unknown', code: null, text: String(err.message ?? err).slice(0, 200) });
  } finally {
    s.close();
  }
  return out;
}
