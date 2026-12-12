import { one, read } from '@/lib/db';

// Live view of one run: status, new events since ?after=, waiting prompts.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const after = Number(new URL(req.url).searchParams.get('after') ?? 0) || 0;
  const run = one<{ status: string; cost_usd: number | null; finished_at: string | null }>('SELECT status, cost_usd, finished_at FROM runs WHERE id = ?', Number(id));
  if (!run) return Response.json({ error: 'no such run' }, { status: 404 });
  const events = read('SELECT id, at, level, text FROM run_events WHERE run_id = ? AND id > ? ORDER BY id LIMIT 500', Number(id), after);
  const prompts = read(`SELECT id, kind, text, connector, url FROM prompts WHERE run_id = ? AND status = 'waiting' ORDER BY id`, Number(id));
  return Response.json({ ...run, events, prompts }, { headers: { 'cache-control': 'no-store' } });
}
