import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { backTo, Flash } from '@/components/flash';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { veyroJson } from '@/lib/cli';
import { read } from '@/lib/db';
import { ago } from '@/lib/utils';
import { BoardActions } from '@/components/board-actions';
import { SignInBadge, SignInChecklist } from '@/components/sign-in-checklist';
import { getLogins } from '@/lib/logins';

type Connector = { id: string; label: string; resumeMode: string; requiresLogin: boolean; loginUrl: string | null; steps: Record<string, string> };
type Stats = { connector: string; total: number; fit: number; queued: number; skipped: number; applied: number; last_seen: string };

const WHO: Record<string, string> = { 'claude-in-chrome': 'Claude in Chrome', playwright: 'Playwright', code: 'code' };
const APPLY_BOARDS = new Set(['naukri', 'linkedin', 'instahyre', 'wellfound', 'yc', 'foundit', 'indeed', 'glassdoor', 'hirist', 'hackajob', 'cutshort', 'shine', 'uplers', 'arc', 'ats', 'google-jobs']);

export default async function Boards({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/boards', q);
  const connectors = (await veyroJson<Connector[]>(['connectors', '--json'])).filter((c) => c.id !== 'gmail');
  const me = await veyroJson<{ targets?: { experience_band?: { min: number; max: number } } }>(['me']);
  const band = me.targets?.experience_band ?? { min: 2, max: 3 };
  const stats = Object.fromEntries(read<Stats>(`SELECT connector, COUNT(*) total,
      SUM(status = 'fit') fit,
      SUM(status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent'))) queued,
      SUM(status = 'skip') skipped, SUM(status = 'applied') applied, MAX(last_seen_at) last_seen
    FROM listings l GROUP BY connector`).map((s) => [s.connector, s]));
  const appsBy = Object.fromEntries(read<{ connector: string; n: number }>(`SELECT connector, COUNT(*) n FROM applications WHERE status IN ('Applied','Responded','Assessment','Interview','Offer','Hired','Rejected') GROUP BY connector`).map((r) => [r.connector, r.n]));
  const sync = Object.fromEntries(read<{ connector: string; slug: string; current: number }>(`SELECT s.connector, v.slug, s.synced_sha256 = v.pdf_sha256 AS current FROM board_resume_sync s JOIN resume_variants v ON v.id = s.resume_variant_id`).map((r) => [r.connector, r]));
  const logins = await getLogins();
  const busy = read(`SELECT id FROM runs WHERE kind = 'agent' AND status = 'running'`).length > 0;
  const lastRun = Object.fromEntries(read<{ connector: string; at: string; status: string }>(`SELECT a.connector, MAX(a.created_at) at, a.status FROM applications a WHERE a.run_id IS NOT NULL GROUP BY a.connector`).map((r) => [r.connector, r]));

  return (
    <>
      <PageTitle title="Boards" sub={`Every source VEYRO searches and applies on. Roles are kept only when the experience they ask for overlaps your ${band.min}–${band.max} year band (change it in Profile → targets).`} />
      <Flash q={q} />
      <div className="mb-6"><SignInChecklist logins={Object.values(logins)} back={back} /></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {connectors.map((c) => {
          const s = stats[c.id];
          const rs = sync[c.id];
          return (
            <Card key={c.id} data-testid={`board-${c.id}`}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2 text-base text-foreground">
                  <Link href={`/boards/${c.id}`} className="hover:text-primary">{c.label}</Link>
                  {c.loginUrl && <a href={c.loginUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-normal text-primary">open <ExternalLink className="size-3" /></a>}
                </CardTitle>
                <div className="flex flex-wrap gap-1">
                  {c.requiresLogin && <SignInBadge login={logins[c.id]} />}
                  {Object.entries(c.steps).map(([step, who]) => <Badge key={step} variant="muted">{step}: {WHO[who] ?? who}</Badge>)}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="grid grid-cols-4 gap-2 text-center">
                  <Link href={`/boards/${c.id}?view=all`} className="rounded-md bg-muted p-2 hover:text-primary"><div className="text-lg font-semibold">{(s?.total ?? 0).toLocaleString()}</div><div className="text-xs text-muted-foreground">seen</div></Link>
                  <Link href={`/boards/${c.id}?view=fit`} className="rounded-md bg-muted p-2 hover:text-primary"><div className="text-lg font-semibold text-primary">{(s?.queued ?? 0).toLocaleString()}</div><div className="text-xs text-muted-foreground">to apply</div></Link>
                  <Link href={`/applications?connector=${c.id}`} className="rounded-md bg-muted p-2 hover:text-primary"><div className="text-lg font-semibold">{appsBy[c.id] ?? 0}</div><div className="text-xs text-muted-foreground">applied</div></Link>
                  <Link href={`/boards/${c.id}?view=skip`} className="rounded-md bg-muted p-2 hover:text-primary"><div className="text-lg font-semibold">{(s?.skipped ?? 0).toLocaleString()}</div><div className="text-xs text-muted-foreground">skipped</div></Link>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <div>Last seen: {s?.last_seen ? ago(s.last_seen) : 'never (searched live during Apply runs)'}{lastRun[c.id] ? ` · last applied ${ago(lastRun[c.id].at)}` : ''}</div>
                  {c.resumeMode === 'profile' && (
                    <div>Resume on this board&apos;s profile: {rs ? <>{rs.slug} <StatusBadge status={rs.current ? 'ok' : 'stale'} /></> : <span className="text-primary">not recorded: upload one (Resumes page) and mark it synced</span>}</div>
                  )}
                  {c.resumeMode === 'per-application' && <div>Uploads the best-fitting resume variant with each application.</div>}
                  {logins[c.id]?.state === 'out' && <div className="text-destructive">Not signed in, so it can&apos;t scan &amp; apply. Sign in to it in Chrome, then press &quot;I&apos;ve signed in&quot; above.</div>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <Link href={`/boards/${c.id}`} className="text-xs text-primary">Open board →</Link>
                  {APPLY_BOARDS.has(c.id) && <BoardActions id={c.id} back={back} canApply={Boolean(c.steps.apply)} busy={busy} signedOut={logins[c.id]?.state === 'out'} />}
                </div>
                {c.steps.find && !c.steps.apply && <p className="text-xs text-muted-foreground">List only: matches go to the queue for the board or company-page pass.</p>}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
