import { closeDeadRuns, getStatus } from '@/lib/waiting';

// Polled by the page frame: what waits on the user, and the run in progress.
export async function GET() {
  await closeDeadRuns();
  return Response.json(await getStatus(), { headers: { 'cache-control': 'no-store' } });
}
