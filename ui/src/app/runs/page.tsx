import Link from 'next/link';
import { Play, Search, Send } from 'lucide-react';
import { DoctorPanel } from '@/components/doctor-panel';
import { Back, backTo, Flash } from '@/components/flash';
import { Pager, paging } from '@/components/pager';
import { Empty, PageTitle } from '@/components/shell';
import type { Search as SearchQ } from '@/components/filters';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, one, read } from '@/lib/db';
import { doctorChecks } from '@/lib/doctor';
import { pipelineLabel } from '@/lib/labels';
import { OUTREACH_OPEN, parentOf } from '@/lib/queries';
import { ago, took } from '@/lib/utils';
import { closeDeadRuns } from '@/lib/waiting';
import { deletePreset, startPreset, startRun } from '../actions';
import { getLogins } from '@/lib/logins';
import { runnableBoards } from '@/lib/connectors';
import { veyroJson } from '@/lib/cli';

export const metadata = { title: 'Runs' };

type Run = { id: number; pipeline: string; connector: string; kind: string; status: string; started_at: string; finished_at: string; dry_run: number; cost_usd: number; params_json: string };

export default async function Runs({ searchParams }: { searchParams: SearchQ }) {
  const q = await searchParams;
  const back = backTo('/runs', q);
  await closeDeadRuns();
  const [doc, logins, boards, config] = await Promise.all([
    doctorChecks(), getLogins(), runnableBoards(), veyroJson<{ runs: { 'default-boards': string[] } }>(['config'])]);
  const BOARDS = boards.filter((c) => c.steps.apply).map((c) => [c.id, c.label] as const);
  // ticked by default: runs.default-boards in veyro.config.yml
  const DEFAULT_BOARDS = new Set(q.boards ? q.boards.split(',') : config.runs['default-boards']);
  const FIND_SOURCES = boards.filter((c) => c.steps.find).map((c) => [c.id, c.label, c.steps.find] as const);
  const started = `FROM runs r WHERE ${parentOf('r')} IS NULL`; // a find's per-source steps are on its own page
  const pg = paging(q, count(`SELECT COUNT(*) n ${started}`));
  const runs = read<Run>(`SELECT id, pipeline, connector, kind, status, started_at, finished_at, dry_run, cost_usd, params_json ${started} ORDER BY id DESC LIMIT ? OFFSET ?`, pg.size, pg.offset);
  const running = one<{ id: number; pipeline: string }>(`SELECT id, pipeline FROM runs WHERE status = 'running' AND kind = 'agent' ORDER BY id DESC LIMIT 1`);
  const leads = count(`SELECT COUNT(*) n FROM outreach WHERE status IN ${OUTREACH_OPEN}`);
  const presets = read<{ name: string; pipeline: string; params_json: string; last_run_at: string | null }>('SELECT name, pipeline, params_json, last_run_at FROM run_presets ORDER BY name');
  const describe = (pipeline: string, json: string) => {
    const p = JSON.parse(json);
    if (pipeline === 'apply') return `scan & apply on ${(p.boards ?? []).join(', ') || 'no board'}, cap ${p.cap}${p.dryRun ? ', dry run' : ''}`;
    if (pipeline === 'find') return `find jobs${p.connector ? ` on ${p.connector}` : ' on every code source'}`;
    if (pipeline === 'reachout') return p.mode === 'draft' ? 'reach out, drafts only' : 'reach out';
    return pipeline;
  };

  return (
    <>
      <PageTitle title="Runs" sub="Start work here and watch it live. Find runs as code. Scan & Apply and Reach-out run Claude Code in the background; their steps show here, and anything that needs your yes or an answer waits in the Inbox." />
      <Flash q={q} />
      {running && (
        <Link href={`/runs/${running.id}`} className="mb-4 block rounded-lg border border-primary/50 bg-primary/10 p-3 text-sm text-primary">
          Run {running.id} ({pipelineLabel(running.pipeline)}) is running: watch it →
        </Link>
      )}

      {presets.length > 0 && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Presets</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {presets.map((p) => (
                <li key={p.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div><span className="font-medium">{p.name}</span> <span className="text-muted-foreground">{describe(p.pipeline, p.params_json)}{p.last_run_at ? ` · last run ${ago(p.last_run_at)}` : ''}</span></div>
                  <div className="flex gap-2">
                    <form action={startPreset}><Back to={back} /><input type="hidden" name="name" value={p.name} /><Button size="sm" disabled={Boolean(running) && p.pipeline !== 'find'}><Play className="size-3.5" /> Run</Button></form>
                    <form action={deletePreset}><Back to={back} /><input type="hidden" name="name" value={p.name} /><Button size="sm" variant="outline" confirm="Delete this preset?">Delete</Button></form>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-foreground"><Search className="size-4" /> Find jobs</CardTitle></CardHeader>
          <CardContent>
            <form action={startRun} className="space-y-3 text-sm">
              <Back to={back} />
              <input type="hidden" name="pipeline" value="find" />
              <p className="text-muted-foreground">Fetch the newest jobs for your target roles from every source that runs as code (company career pages, public feeds, YC), or from one board. Each job is screened and scored against your profile for free, its company researched, and each board&apos;s best new jobs (up to its fetch budget) are triaged on a small model and fill the Inbox&apos;s ready-to-apply list.</p>
              <Select name="connector" aria-label="source" options={[['', 'all code sources (fetch all)'], ...FIND_SOURCES.map(([id, label, how]) => [id, `${label}${how === 'code' ? '' : ' (in your Chrome)'}`] as [string, string])]} className="w-full" />
              <label className="flex items-center gap-2"><input type="checkbox" name="triage" defaultChecked /> Triage new roles with Haiku</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="offline" /> Offline (re-read saved pages only)</label>
              <Input name="presetName" aria-label="save as preset" placeholder="Save as preset (optional name)" className="w-full" />
              <Button type="submit" className="w-full"><Play className="size-4" /> Run find</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:row-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2 text-foreground"><Play className="size-4" /> Scan &amp; Apply</CardTitle></CardHeader>
          <CardContent>
            <form action={startRun} className="space-y-3 text-sm">
              <Back to={back} />
              <input type="hidden" name="pipeline" value="apply" />
              <p className="text-muted-foreground">One pass per board, in your signed-in Chrome: search with the board&apos;s filters, keep only roles that fit your rules and experience band, apply to them. Each job is read once. Every submit passes the gates; when it needs you, it asks in the Inbox.</p>
              <fieldset className="grid grid-cols-2 gap-1">
                <legend className="mb-1 text-xs text-muted-foreground">Boards</legend>
                {BOARDS.map(([id, label]) => {
                  const out = logins[id]?.state === 'out';
                  return (
                    <label key={id} className={`flex items-center gap-2 ${out ? 'text-muted-foreground' : ''}`} title={out ? 'Not signed in: sign in first (Settings, Connectors & sign-ins)' : undefined}>
                      <input type="checkbox" name="boards" value={id} defaultChecked={DEFAULT_BOARDS.has(id) && !out} disabled={out} /> {label}
                      {out && <span className="text-xs text-destructive">not signed in</span>}
                    </label>
                  );
                })}
              </fieldset>
              <label className="block space-y-1"><span className="text-xs text-muted-foreground">Cap per board</span><Input name="cap" type="number" min={1} max={50} defaultValue={10} className="w-full" /></label>
              <label className="block space-y-1"><span className="text-xs text-muted-foreground">Model</span>
                <Select name="model" aria-label="model" options={[['sonnet', 'Sonnet, medium effort (recommended)'], ['opus', 'Opus (slower, more careful, costs more)'], ['haiku', 'Haiku (cheapest)']]} className="w-full" />
              </label>
              <label className="flex items-start gap-2 rounded-md border border-primary/40 bg-primary/5 p-2">
                <input type="checkbox" name="dryRun" defaultChecked className="mt-0.5" />
                <span><b>Dry run</b>: fill every form but never click the final Submit. Check the answers on each application, then run for real.</span>
              </label>
              <Input name="presetName" aria-label="save as preset" placeholder="Save as preset (optional name)" className="w-full" />
              <Button type="submit" className="w-full" disabled={Boolean(running)}><Play className="size-4" /> Start scan &amp; apply</Button>
              {running && <p className="text-xs text-muted-foreground">Run {running.id} is still going; one Claude run at a time.</p>}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-foreground"><Send className="size-4" /> Reach out</CardTitle></CardHeader>
          <CardContent>
            <form action={startRun} className="space-y-3 text-sm">
              <Back to={back} />
              <input type="hidden" name="pipeline" value="reachout" />
              <p className="text-muted-foreground">{leads ? `Write and send the ${leads} waiting lead${leads === 1 ? '' : 's'} and drafts` : 'No lead or draft is waiting right now. This run writes and sends them'} (emails with your resume attached, LinkedIn notes), plus due follow-ups. Each one passes the outreach gates.</p>
              <Select name="mode" aria-label="mode" options={[['send', 'Send'], ['draft', 'Save as Gmail drafts only']]} className="w-full" />
              <Input name="presetName" aria-label="save as preset" placeholder="Save as preset (optional name)" className="w-full" />
              <Button type="submit" className="w-full" disabled={Boolean(running) || leads === 0}><Play className="size-4" /> Start reach-out run</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="mb-6"><DoctorPanel checks={doc.checks} chrome={doc.chrome} back={back} /></div>

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">History</h2>
      {runs.length === 0 ? <Empty>No runs yet.</Empty> : (
        <Table>
          <THead><TR><TH>#</TH><TH>What</TH><TH>Status</TH><TH>Started</TH><TH>Took</TH><TH>Cost</TH></TR></THead>
          <TBody>
            {runs.map((r) => {
              const p = r.params_json ? JSON.parse(r.params_json) : {};
              return (
                <TR key={r.id}>
                  <TD><Link href={`/runs/${r.id}`} className="text-primary">{r.id}</Link></TD>
                  <TD>
                    <Link href={`/runs/${r.id}`} className="hover:text-primary">{pipelineLabel(r.pipeline)}{r.connector || p.connector ? ` · ${r.connector ?? p.connector}` : ''}</Link>
                    <div className="text-xs text-muted-foreground">{[p.boards?.join(', '), r.dry_run ? 'dry run' : '', r.kind === 'agent' ? 'Claude' : r.kind === 'cli' ? 'code' : 'from a terminal or chat'].filter(Boolean).join(' · ')}</div>
                  </TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{ago(r.started_at)}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{r.finished_at ? took(r.started_at, r.finished_at) : '…'}</TD>
                  <TD className="text-muted-foreground">{r.cost_usd != null ? `$${r.cost_usd.toFixed(2)}` : ''}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
