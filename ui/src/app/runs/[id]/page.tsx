import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Pause, Play, Square } from 'lucide-react';
import { Back, backTo, Flash } from '@/components/flash';
import { LiveLog } from '@/components/live-log';
import { PromptCard, type Prompt } from '@/components/prompt-card';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { one, read } from '@/lib/db';
import { pipelineLabel } from '@/lib/labels';
import { parentOf } from '@/lib/queries';
import { ago, took } from '@/lib/utils';
import { closeDeadRuns } from '@/lib/waiting';
import { pauseRun, resumeRun, stopRun } from '../../actions';

type Run = { id: number; pipeline: string; connector: string; kind: string; status: string; started_at: string; finished_at: string; dry_run: number; cost_usd: number; params_json: string; summary_json: string; launcher: string | null; session_id: string | null };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: `Run ${(await params).id}` };
}

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  await closeDeadRuns();
  const run = one<Run>('SELECT * FROM runs WHERE id = ?', Number(id));
  if (!run) notFound();
  const back = backTo(`/runs/${run.id}`, q);
  const events = read<{ id: number; at: string; level: string; text: string }>('SELECT id, at, level, text FROM run_events WHERE run_id = ? ORDER BY id', run.id);
  const prompts = read<Prompt>(`SELECT * FROM prompts WHERE run_id = ? AND status = 'waiting' ORDER BY id`, run.id);
  const p = run.params_json ? JSON.parse(run.params_json) : {};
  const applied = read<{ id: number; company: string; role: string; status: string; connector: string }>(
    `SELECT id, company_name AS company, role, status, connector FROM applications WHERE run_id = ? ORDER BY id`, run.id);
  const sources = run.pipeline === 'find' && run.kind === 'cli'
    ? read<{ id: number; connector: string; status: string }>(`SELECT r.id, r.connector, r.status FROM runs r WHERE r.id > ? AND ${parentOf('r')} = ? ORDER BY r.id`, run.id, run.id) : [];
  const running = run.status === 'running';
  const summary = run.summary_json ? JSON.parse(run.summary_json) : {};
  const paused = run.status === 'partial' && summary.paused && run.session_id;

  return (
    <>
      <Link href="/runs" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" /> All runs</Link>
      <PageTitle title={`Run ${run.id}: ${pipelineLabel(run.pipeline)}`} sub={[run.connector ?? p.connector, p.boards?.join(', '), run.dry_run ? 'dry run' : '', p.cap ? `cap ${p.cap}/board` : '', `started ${ago(run.started_at)}`, run.finished_at ? `took ${took(run.started_at, run.finished_at)}` : '', run.cost_usd != null ? `$${run.cost_usd.toFixed(2)}` : ''].filter(Boolean).join(' · ')}>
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
      {summary.error && !running && <p className="mb-4 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm">{String(summary.error)}</p>}
      {prompts.length > 0 && <div className="mb-4 space-y-3">{prompts.map((x) => <PromptCard key={x.id} p={x} back={back} />)}</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={run.pipeline === 'apply' || sources.length ? 'lg:col-span-2' : 'lg:col-span-3'}><LiveLog runId={run.id} initial={events} running={running} /></div>
        {sources.length > 0 && (
          <Card>
            <CardHeader><CardTitle>Sources ({sources.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {sources.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2"><Link href={`/runs/${s.id}`} className="hover:text-primary">{s.connector}</Link><StatusBadge status={s.status} /></div>
              ))}
            </CardContent>
          </Card>
        )}
        {run.pipeline === 'apply' && <Card>
          <CardHeader><CardTitle>Applications in this run ({applied.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {applied.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2">
                <Link href={`/applications/${a.id}`} className="hover:text-primary">{a.company} · <span className="text-muted-foreground">{a.role}</span></Link>
                <StatusBadge status={a.status} />
              </div>
            ))}
            {applied.length === 0 && <div className="text-muted-foreground">{running ? 'None yet.' : 'None.'}</div>}
          </CardContent>
        </Card>}
      </div>
    </>
  );
}
