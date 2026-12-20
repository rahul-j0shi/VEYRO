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
import { count, read } from '@/lib/db';
import { doctorChecks } from '@/lib/doctor';
import { ago } from '@/lib/utils';
import { deletePreset, startPreset, startRun } from '../actions';
import { getLogins } from '@/lib/logins';
import { runnableBoards } from '@/lib/connectors';
import { veyroJson } from '@/lib/cli';


type Run = { id: number; pipeline: string; connector: string; kind: string; status: string; started_at: string; finished_at: string; dry_run: number; cost_usd: number; params_json: string };

export default async function Runs({ searchParams }: { searchParams: SearchQ }) {
  const q = await searchParams;
  const back = backTo('/runs', q);
  const doc = await doctorChecks();
  const logins = await getLogins();
  const BOARDS = (await runnableBoards()).map((c) => [c.id, c.label, c] as const);
  // ticked by default: runs.default-boards in veyro.config.yml
  const DEFAULT_BOARDS = new Set(q.boards ? q.boards.split(',') : (await veyroJson<{ runs: { 'default-boards': string[] } }>(['config'])).runs['default-boards']);
  const FIND_SOURCES = (await runnableBoards()).filter((c) => c.steps.find).map((c) => [c.id, c.label, c.steps.find] as const);
  const total = count('SELECT COUNT(*) n FROM runs');
  const pg = paging(q, total);
  const runs = read<Run>(`SELECT id, pipeline, connector, kind, status, started_at, finished_at, dry_run, cost_usd, params_json FROM runs ORDER BY id DESC LIMIT ? OFFSET ?`, pg.size, pg.offset);
  const running = runs.find((r) => r.status === 'running' && r.kind === 'agent');
  const leads = count(`SELECT COUNT(*) n FROM outreach WHERE status IN ('needs_you','drafted')`);
  const presets = read<{ name: string; pipeline: string; params_json: string; last_run_at: string | null }>('SELECT name, pipeline, params_json, last_run_at FROM run_presets ORDER BY name');
  const describe = (pipeline: string, json: string) => {
    const p = JSON.parse(json);
    if (pipeline === 'apply') return `apply on ${(p.boards ?? []).join(', ')}, cap ${p.cap}${p.dryRun ? ', dry run' : ''}`;
    if (pipeline === 'find') return `find${p.connector ? ` on ${p.connector}` : ' on all sources'}`;
    if (pipeline === 'reachout') return p.mode === 'draft' ? 'reach out, drafts only' : 'reach out';
    return pipeline;
  };

  return (
    <>
      <PageTitle title="Runs" sub="Start work here and watch it live. Find runs as code. Scan & Apply and Reach-out run Claude Code in the background; their steps show here, and anything that needs your yes or an answer waits in the Inbox." />
      <Flash q={q} />
      {running && (
        <Link href={`/runs/${running.id}`} className="mb-4 block rounded-lg border border-primary/50 bg-primary/10 p-3 text-sm text-primary">
          Run {running.id} ({running.pipeline}) is running: watch it →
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
                    <form action={deletePreset}><Back to={back} /><input type="hidden" name="name" value={p.name} /><Button size="sm" variant="outline">Delete</Button></form>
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
              <label className="space-y-1"><span className="text-xs text-muted-foreground">Model</span>
                <Select name="model" aria-label="model" options={[['sonnet', 'Sonnet 5, medium effort (recommended)'], ['opus', 'Opus 5.5 (slower, more careful)'], ['haiku', 'Haiku 4.5 (cheapest)']]} className="w-full" />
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
              <p className="text-muted-foreground">Write and send the {leads} waiting leads and drafts (emails with your resume attached, LinkedIn notes), plus due follow-ups. Each one passes the outreach gates.</p>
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
              const took = r.finished_at ? Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 1000) : null;
              return (
                <TR key={r.id}>
                  <TD><Link href={`/runs/${r.id}`} className="text-primary">{r.id}</Link></TD>
                  <TD>
                    <Link href={`/runs/${r.id}`} className="hover:text-primary">{r.pipeline}{r.connector ? ` · ${r.connector}` : ''}</Link>
                    <div className="text-xs text-muted-foreground">{[p.boards?.join(', '), r.dry_run ? 'dry run' : '', r.kind === 'agent' ? 'Claude' : r.kind === 'cli' ? 'code' : ''].filter(Boolean).join(' · ')}</div>
                  </TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="text-muted-foreground">{ago(r.started_at)}</TD>
                  <TD className="text-muted-foreground">{took === null ? '…' : took < 120 ? `${took}s` : `${Math.round(took / 60)}m`}</TD>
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
