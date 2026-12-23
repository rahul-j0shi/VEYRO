import { ExternalLink } from 'lucide-react';
import { Empty } from '@/components/shell';
import Link from 'next/link';
import { dateRange, Filters, withBoard, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { FRESHEST_FIRST, QUEUE_WHERE } from '@/lib/queries';
import { day } from '@/lib/utils';

type Row = { id: number; connector: string; company: string; title: string; location: string; region: string; priority: string; score: number | null; url: string; reason: string; posted: string | null; fetched: string };

// Fit roles not applied to yet, in the order Scan & Apply works through them.
export async function ReadyToApply({ q: raw }: { q: Awaited<Search> }) {
  const q = withBoard(raw);
  const where = [QUEUE_WHERE];
  const args: (string | number)[] = [];
  if (q.region) { where.push('l.region = ?'); args.push(q.region); }
  const board = q.board;
  if (board) { where.push('l.connector = ?'); args.push(board); }
  if (q.company) { where.push('l.company_name LIKE ?'); args.push(`%${q.company}%`); }
  if (q.score && Number.isFinite(Number(q.score))) { where.push('s.total >= ?'); args.push(Number(q.score)); }
  dateRange(where, args, 'COALESCE(l.posted_at, l.first_seen_at)', q, 'posted');
  const from = 'FROM listings l LEFT JOIN listing_scores s ON s.listing_id = l.id';
  const total = count(`SELECT COUNT(*) n ${from} WHERE ${where.join(' AND ')}`, ...args);
  const pg = paging(q, total);
  const rows = read<Row>(`SELECT l.id, l.connector, l.company_name AS company, l.title, l.location, l.region, l.priority,
      s.total AS score, l.url, COALESCE(l.fit_reason, s.reasons) AS reason, l.posted_at AS posted, l.first_seen_at AS fetched ${from} WHERE ${where.join(' AND ')}
      ORDER BY ${q.sort === 'score' ? 'COALESCE(s.total, -1) DESC, ' : ''}${FRESHEST_FIRST} LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const boards = read<{ c: string }>(`SELECT DISTINCT connector c FROM listings l WHERE ${QUEUE_WHERE} ORDER BY 1`).map((r) => r.c);

  return (
    <section data-testid="ready-to-apply">
      <h2 className="mb-1 text-sm font-medium text-primary">Ready to apply ({total})</h2>
      <p className="mb-3 text-xs text-muted-foreground">Fit roles not applied to yet, newest first: the order a Scan &amp; Apply run takes them in.
        {board && <> <Link href={`/runs?boards=${encodeURIComponent(board)}`} className="text-primary">Apply on {board} →</Link></>}</p>
      <Filters values={q} fields={[
        { name: 'board', type: 'select', options: ['', ...boards] },
        { name: 'company', type: 'search', placeholder: 'company' },
        { name: 'score', type: 'number', placeholder: 'score at least' },
        { name: 'region', type: 'select', options: ['', 'india', 'remote', 'abroad'] },
        { name: 'posted', type: 'daterange', label: 'Posted' },
        { name: 'sort', type: 'select', options: [['', 'newest first'], ['score', 'best score first']] },
      ]} />
      {rows.length === 0 ? <Empty>{board || q.company || q.score || q.region || q.posted_from || q.posted_to ? 'No ready role matches these filters.' : <>Nothing ready. Start a Find run on <Link href="/runs" className="text-primary">Runs</Link>.</>}</Empty> : (
        <Table>
          <THead><TR><TH>Score</TH><TH>Company</TH><TH>Role</TH><TH>Board</TH><TH>Location</TH><TH>Posted</TH><TH>Fetched</TH><TH>Why</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium text-primary">{r.score ?? '—'}</TD>
                <TD>{r.company}</TD>
                <TD><a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">{r.title} <ExternalLink className="size-3 shrink-0" /></a>{r.priority === 'must_apply' && <div><Badge>must apply</Badge></div>}</TD>
                <TD className="text-muted-foreground">{r.connector}</TD>
                <TD className="text-muted-foreground">{r.location} {r.region && <Badge variant="muted">{r.region}</Badge>}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{r.posted ? day(r.posted) : ''}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.fetched)}</TD>
                <TD className="max-w-md text-xs text-muted-foreground">{r.reason}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </section>
  );
}
