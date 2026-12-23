import { ExternalLink } from 'lucide-react';
import { Empty, PageTitle, SectionTabs, DISCOVER_TABS } from '@/components/shell';
import { dateRange, Filters, withBoard, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { statusOptions } from '@/lib/labels';
import { day } from '@/lib/utils';

export const metadata = { title: 'Discover' };

type Row = { id: number; connector: string; company: string; title: string; location: string; region: string; status: string; score: number | null; url: string; why: string; fetched: string; posted: string | null; min_years: number | null; max_years: number | null };

const years = (lo: number | null, hi: number | null) => (lo == null && hi == null ? '' : hi == null ? `${lo}+ yrs` : `${lo ?? 0}-${hi} yrs`);
const SORTS: Record<string, string> = {
  fetched: 'l.first_seen_at DESC',
  posted: 'COALESCE(l.posted_at, l.first_seen_at) DESC',
  score: 'COALESCE(s.total, -1) DESC, l.first_seen_at DESC',
};

// Every job VEYRO has fetched, from every board, whatever happened to it.
export default async function Listings({ searchParams }: { searchParams: Search }) {
  const q = withBoard(await searchParams);
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.q) { where.push('(l.title LIKE ? OR l.company_name LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.company) { where.push('l.company_name LIKE ?'); args.push(`%${q.company}%`); }
  if (q.status) { where.push('l.status = ?'); args.push(q.status); }
  if (q.region) { where.push('l.region = ?'); args.push(q.region); }
  if (q.board) { where.push('l.connector = ?'); args.push(q.board); }
  if (q.score && Number.isFinite(Number(q.score))) { where.push('s.total >= ?'); args.push(Number(q.score)); }
  dateRange(where, args, 'l.first_seen_at', q, 'fetched');
  dateRange(where, args, 'COALESCE(l.posted_at, l.first_seen_at)', q, 'posted');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = 'FROM listings l LEFT JOIN listing_scores s ON s.listing_id = l.id';
  const total = count(`SELECT COUNT(*) n ${from} ${w}`, ...args);
  const pg = paging(q, total);
  const rows = read<Row>(`SELECT l.id, l.connector, l.company_name AS company, l.title, l.location, l.region, l.status, s.total AS score, l.url,
      CASE WHEN l.status = 'skip' THEN COALESCE(l.skip_reason, l.fit_reason) ELSE COALESCE(l.fit_reason, s.reasons) END AS why, l.first_seen_at AS fetched, l.posted_at AS posted, l.min_years, l.max_years
    ${from} ${w} ORDER BY ${SORTS[q.sort ?? ''] ?? SORTS.fetched}, l.id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const boards = read<{ c: string }>(`SELECT DISTINCT connector c FROM listings ORDER BY 1`).map((r) => r.c);

  return (
    <>
      <PageTitle title="Discover" sub={`Every job VEYRO has fetched, from every board, with its score out of 100 and why it was kept or skipped. ${total.toLocaleString()} ${total === 1 ? 'matches' : 'match'}.`} />
      <SectionTabs tabs={DISCOVER_TABS} active="/listings" />
      <Filters values={q} fields={[
        { name: 'q', type: 'search', placeholder: 'title or company' },
        { name: 'board', type: 'select', options: ['', ...boards] },
        { name: 'status', type: 'select', options: ['', ...statusOptions(['new', 'seen', 'fit', 'maybe', 'skip', 'applied', 'stale', 'closed'])] },
        { name: 'region', type: 'select', options: ['', 'india', 'remote', 'abroad'] },
        { name: 'score', type: 'number', placeholder: 'score at least' },
        { name: 'fetched', type: 'daterange', label: 'Fetched' },
        { name: 'posted', type: 'daterange', label: 'Posted' },
        { name: 'sort', type: 'select', options: [['', 'newest fetched'], ['posted', 'newest posted'], ['score', 'best score']] },
      ]} />
      {rows.length === 0 ? <Empty>No jobs match.</Empty> : (
        <Table>
          <THead><TR><TH>Fetched</TH><TH>Posted</TH><TH>Board</TH><TH>Company</TH><TH>Role</TH><TH>Location</TH><TH>Experience</TH><TH>Score</TH><TH>Status</TH><TH>Why</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.fetched)}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{r.posted ? day(r.posted) : ''}</TD>
                <TD className="text-muted-foreground">{r.connector}</TD>
                <TD className="font-medium">{r.company}</TD>
                <TD><a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">{r.title} <ExternalLink className="size-3 shrink-0" /></a></TD>
                <TD className="text-muted-foreground">{r.location} {r.region && <Badge variant="muted">{r.region}</Badge>}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{years(r.min_years, r.max_years)}</TD>
                <TD className="font-medium text-primary">{r.score ?? ''}</TD>
                <TD><StatusBadge status={r.status} /></TD>
                <TD className="max-w-sm text-xs text-muted-foreground">{r.why}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
