import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Pause, Play, Square } from 'lucide-react';
import { Back, backTo, Flash } from '@/components/flash';
import { LiveLog } from '@/components/live-log';
import { PromptCard, type Prompt } from '@/components/prompt-card';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { one, read } from '@/lib/db';
import { ago } from '@/lib/utils';
import { pauseRun, resumeRun, stopRun } from '../../actions';

type Run = { id: number; pipeline: string; connector: string; kind: string; status: string; started_at: string; finished_at: string; dry_run: number; cost_usd: number; params_json: string; summary_json: string; launcher: string | null; session_id: string | null };

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  const run = one<Run>('SELECT * FROM runs WHERE id = ?', Number(id));
  if (!run) notFound();
  const back = backTo(`/runs/${run.id}`, q);
  const events = read<{ id: number; at: string; level: string; text: string }>('SELECT id, at, level, text FROM run_events WHERE run_id = ? ORDER BY id', run.id);
  const prompts = read<Prompt>(`SELECT * FROM prompts WHERE run_id = ? AND status = 'waiting' ORDER BY id`, run.id);
  const p = run.params_json ? JSON.parse(run.params_json) : {};
  const applied = read<{ id: number; company: string; role: string; status: string; connector: string }>(
    `SELECT id, company_name AS company, role, status, connector FROM applications WHERE run_id = ? ORDER BY id`, run.id);
  const running = run.status === 'running';
  const summary = run.summary_json ? JSON.parse(run.summary_json) : {};
  const paused = run.status === 'partial' && summary.paused && run.session_id;

  return (
    <>
      <PageTitle title={`Run ${run.id}: ${run.pipeline}`} sub={[p.boards?.join(', '), run.dry_run ? 'dry run' : '', p.cap ? `cap ${p.cap}/board` : '', `started ${ago(run.started_at)}`, run.cost_usd != null ? `$${run.cost_usd.toFixed(2)}` : ''].filter(Boolean).join(' · ')}>
        <div className="flex items-center gap-3">
          <StatusBadge status={paused ? 'paused' : run.status} />
          {running && run.launcher === 'headless' && (
            <form action={pauseRun}>
              <Back to={back} />
              <input type="hidden" name="run" value={run.id} />
              <Button size="sm" variant="outline"><Pause className="size-3.5" /> Pause</Button>
            </form>
          )}
          {paused && (
            <form action={resumeRun}>
              <Back to={back} />
              <input type="hidden" name="run" value={run.id} />
              <Button size="sm"><Play className="size-3.5" /> Resume</Button>
            </form>
          )}
          {running && run.kind && (
            <form action={stopRun}>
              <Back to={back} />
              <input type="hidden" name="run" value={run.id} />
              <Button size="sm" variant="destructive"><Square className="size-3.5" /> Stop run</Button>
            </form>
          )}
        </div>
      </PageTitle>
      <Flash q={q} />
      {prompts.length > 0 && <div className="mb-4 space-y-3">{prompts.map((x) => <PromptCard key={x.id} p={x} back={back} />)}</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><LiveLog runId={run.id} initial={events} running={running} /></div>
        <Card>
          <CardHeader><CardTitle>Applications in this run ({applied.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {applied.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2">
                <Link href={`/applications/${a.id}`} className="hover:text-primary">{a.company} · <span className="text-muted-foreground">{a.role}</span></Link>
                <StatusBadge status={a.status} />
              </div>
            ))}
            {applied.length === 0 && <div className="text-muted-foreground">{run.pipeline === 'apply' ? 'None yet.' : 'Not an apply run.'}</div>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
