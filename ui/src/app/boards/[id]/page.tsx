import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { BoardActions } from '@/components/board-actions';
import { SignInRow } from '@/components/sign-in-checklist';
import { getLogins } from '@/lib/logins';
import { backTo, Flash } from '@/components/flash';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Empty, PageTitle } from '@/components/shell';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { veyroJson } from '@/lib/cli';
import { count, one, read } from '@/lib/db';
import { getConnectors } from '@/lib/connectors';
import { FRESHEST_FIRST, NOT_APPLIED, QUEUE_WHERE } from '@/lib/queries';
import { ago, cn, day } from '@/lib/utils';

type Row = { id: number; company: string; title: string; location: string; region: string; status: string; score: number | null; url: string; why: string; posted: string | null; fetched: string; min_years: number; max_years: number; apply_method: string };

const VIEWS: [string, string, string][] = [
  ['fit', 'To apply', QUEUE_WHERE],
  ['maybe', 'Maybe', `l.status = 'maybe'`],
  ['seen', 'Awaiting triage', `l.status IN ('new','seen')`],
  ['applied', 'Applied', `(l.status = 'applied' OR NOT ${NOT_APPLIED})`],
  ['skip', 'Skipped', `l.status IN ('skip','stale','closed')`],
  ['all', 'All', '1 = 1'],
];

const years = (lo: number | null, hi: number | null) => (lo == null && hi == null ? '' : hi == null ? `${lo}+ yrs` : `${lo ?? 0}-${hi} yrs`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: (await getConnectors()).find((c) => c.id === id)?.label ?? id };
}

export default async function Board({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  const c = (await getConnectors()).find((x) => x.id === id); // boards that are off have a page too
  if (!c) notFound();
  const view = VIEWS.find(([v]) => v === q.view) ?? VIEWS[0];
  const back = backTo(`/boards/${id}`, q);
  const [logins, flowRows] = await Promise.all([
    c.requiresLogin ? getLogins() : null,
    veyroJson<{ connector: string; flows: { flow: string; path: string; source: string; default: string }[] }[]>(['flows', id, '--json']).catch(() => []), // none while it is off
  ]);
  const login = logins?.[id];
  const busy = Boolean(one(`SELECT id FROM runs WHERE kind = 'agent' AND status = 'running'`));
  const counts = Object.fromEntries(VIEWS.map(([v, , w]) => [v, count(`SELECT COUNT(*) n FROM listings l WHERE l.connector = ? AND ${w}`, id)]));

  const where = [`l.connector = ?`, view[2]];
  const args: string[] = [id];
  if (q.q) { where.push('(l.title LIKE ? OR l.company_name LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.region) { where.push('l.region = ?'); args.push(q.region); }
  const w = where.join(' AND ');
  const pg = paging(q, count(`SELECT COUNT(*) n FROM listings l WHERE ${w}`, ...args));
  const rows = read<Row>(`SELECT l.id, l.company_name AS company, l.title, l.location, l.region, l.status, s.total AS score, l.url,
      CASE WHEN l.status = 'skip' THEN COALESCE(l.skip_reason, l.fit_reason) ELSE COALESCE(l.fit_reason, s.reasons) END AS why, l.posted_at AS posted, l.first_seen_at AS fetched, l.min_years, l.max_years, l.apply_method
    FROM listings l LEFT JOIN listing_scores s ON s.listing_id = l.id WHERE ${w} ORDER BY ${FRESHEST_FIRST} LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const lastApply = one<{ id: number; status: string; started_at: string }>(`SELECT r.id, r.status, r.started_at FROM runs r WHERE r.pipeline = 'apply' AND r.params_json LIKE ? ORDER BY r.id DESC LIMIT 1`, `%"${id}"%`);
  const flows = flowRows[0]?.flows ?? [];
  // find and apply often share one playbook file: one row per file
  const files = [...new Map(flows.map((f) => [f.default, { ...f, flows: flows.filter((g) => g.default === f.default).map((g) => g.flow) }])).values()];
  const lastScan = one<{ id: number; status: string; started_at: string }>(`SELECT id, status, started_at FROM runs WHERE pipeline = 'find' AND connector = ? ORDER BY id DESC LIMIT 1`, id);

  return (
    <>
      <Link href="/boards" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" /> All connectors</Link>
      <PageTitle title={c.label} sub={`${lastScan ? `Last scan ${ago(lastScan.started_at)} (${lastScan.status})` : lastApply ? `Last scan & apply ${ago(lastApply.started_at)} (${lastApply.status})` : 'Not run yet'} · To apply holds only roles that pass your rules.`}>
        <div className="flex flex-wrap items-center gap-3">
          {c.loginUrl && <a href={c.loginUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">open site <ExternalLink className="size-3 shrink-0" /></a>}
          {c.state === 'active' && <BoardActions id={id} back={back} findBy={c.steps.find} canApply={Boolean(c.steps.apply)} busy={busy} signedOut={login?.state === 'out'} />}
        </div>
      </PageTitle>
      <Flash q={q} />
      {c.state !== 'active' && <p className="mb-4 rounded-lg border p-3 text-sm text-muted-foreground">This source is {c.state}, so runs leave it out. {c.reason && `${c.reason.charAt(0).toUpperCase()}${c.reason.slice(1)}`} <Link href="/boards" className="text-primary">Connectors &amp; sign-ins</Link></p>}
      {login && <ul className={cn('mb-4 rounded-lg border px-3 text-sm', login.state === 'out' ? 'border-destructive/50 bg-destructive/5' : '')}><SignInRow login={login} back={back} /></ul>}
      {lastScan?.status === 'running' && <Link href={`/runs/${lastScan.id}`} className="mb-4 block rounded-lg border border-primary/50 bg-primary/10 p-3 text-sm text-primary">A scan of this board is running: watch it →</Link>}

      {files.length > 0 && (
        <div className="mb-4 rounded-lg border p-3 text-sm" data-testid="board-flows">
          <div className="mb-1 font-medium">How VEYRO works on {c.label}</div>
          <ul className="space-y-1">
            {files.map((f) => (
              <li key={f.default} className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">{f.flows.join(' and ')}:</span>
                <Badge variant={f.source === 'yours' ? 'default' : 'muted'}>{f.source === 'yours' ? 'your version' : 'default'}</Badge>
                <Link href={`/boards/${id}/flows/${f.flows[0]}`} className="text-primary">{f.source === 'yours' ? 'Edit' : 'Customise'}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <nav className="mb-4 flex flex-wrap gap-1 border-b" data-testid="board-views">
        {VIEWS.map(([v, label]) => (
          <Link key={v} href={`/boards/${id}?view=${v}`} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', v === view[0] ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {label} <span className="text-xs text-muted-foreground">{counts[v].toLocaleString()}</span>
          </Link>
        ))}
      </nav>

      <Filters values={q} keep={['view']} fields={[
        { name: 'q', type: 'search', placeholder: 'title or company' },
        { name: 'region', type: 'select', options: ['', 'india', 'remote', 'abroad'] },
      ]} />

      {rows.length === 0 ? (
        <Empty>{view[0] === 'fit' ? c.state !== 'active' ? 'Nothing queued here.' : c.steps.find === 'code' ? 'Nothing queued from this source. Refresh fetches its newest roles and triages them.' : 'Nothing queued from this board. Scan & Apply finds and applies in one pass.' : 'Nothing here.'}</Empty>
      ) : (
        <Table>
          <THead><TR><TH>Company</TH><TH>Role</TH><TH>Location</TH><TH>Experience</TH><TH>Score</TH><TH>Status</TH><TH>Why</TH><TH>Posted</TH><TH>Fetched</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium">{r.company}</TD>
                <TD><a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">{r.title} <ExternalLink className="size-3 shrink-0" /></a>{r.apply_method === 'external' && <div><Badge variant="muted">applies on company site</Badge></div>}</TD>
                <TD className="text-muted-foreground">{r.location} {r.region && <Badge variant="muted">{r.region}</Badge>}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{years(r.min_years, r.max_years)}</TD>
                <TD className="font-medium text-primary">{r.score ?? ''}</TD>
                <TD><StatusBadge status={r.status} /></TD>
                <TD className="max-w-sm text-xs text-muted-foreground">{r.why}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.posted)}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.fetched)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
