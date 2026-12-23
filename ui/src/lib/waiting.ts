import { count, one, read } from './db';
import { veyro, veyroJson } from './cli';
import { BLOCKED } from './queries';
import type { Login } from './logins';

// What waits on the user, counted once: the Inbox badge, the dashboard tile and the banner all use it.
export type Status = { prompts: number; waiting: number; run: { id: number; pipeline: string } | null };

// Which boards are on changes rarely, and asking the CLI costs a process: remembered for a minute.
const KEEP_MS = 60_000;
const memo = globalThis as typeof globalThis & { veyroLoginBoards?: { at: number; ids: string[] } };
async function loginBoards() {
  if (!memo.veyroLoginBoards || Date.now() - memo.veyroLoginBoards.at > KEEP_MS) {
    memo.veyroLoginBoards = { at: Date.now(), ids: (await veyroJson<Login[]>(['login', 'status'])).map((l) => l.id) };
  }
  return memo.veyroLoginBoards.ids;
}
export const forgetLoginBoards = () => { memo.veyroLoginBoards = undefined; };

export async function getStatus(): Promise<Status> {
  const prompts = count(`SELECT COUNT(*) n FROM prompts WHERE status = 'waiting'`);
  const on = new Set(await loginBoards());
  const signedOut = read<{ key: string }>(`SELECT key FROM settings WHERE key LIKE 'login:%' AND value LIKE '%"state":"out"%'`).filter((r) => on.has(r.key.slice(6))).length;
  return {
    prompts,
    waiting: prompts + signedOut
      + count('SELECT COUNT(*) n FROM open_questions WHERE answer IS NULL')
      + count(`SELECT COUNT(*) n FROM applications WHERE status IN ${BLOCKED}`),
    run: one<{ id: number; pipeline: string }>(`SELECT id, pipeline FROM runs WHERE status = 'running' AND kind IS NOT NULL ORDER BY id DESC LIMIT 1`) ?? null,
  };
}

/** Close runs whose process is gone (a crash, a reboot), so nothing shows as running forever. */
export async function closeDeadRuns() {
  const gone = read<{ pid: number | null }>(`SELECT pid FROM runs WHERE status = 'running' AND kind IS NOT NULL`).some(({ pid }) => {
    if (!pid) return false; // just started; the CLI decides after a day
    try {
      process.kill(pid, 0);
      return false;
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === 'ESRCH';
    }
  });
  if (gone) await veyro(['agent', 'reap']);
}
