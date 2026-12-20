import { ExternalLink } from 'lucide-react';
import { Empty, PageTitle, SectionTabs, DISCOVER_TABS } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { day } from '@/lib/utils';

type Row = { id: number; connector: string; company: string; title: string; location: string; region: string; status: string; score: number; url: string; why: string; seen: string };

export default async function Listings({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const where: string[] = [];
  const args: string[] = [];
  if (q.q) { where.push('(title LIKE ? OR company_name LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.status) { where.push('status = ?'); args.push(q.status); }
  if (q.region) { where.push('region = ?'); args.push(q.region); }
  if (q.connector) { where.push('connector = ?'); args.push(q.connector); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = count(`SELECT COUNT(*) n FROM listings ${w}`, ...args);
  const pg = paging(q, total);
  const rows = read<Row>(`SELECT id, connector, company_name AS company, title, location, region, status, fit_score AS score, url,
      COALESCE(fit_reason, skip_reason) AS why, first_seen_at AS seen FROM listings ${w} ORDER BY first_seen_at DESC, id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const connectors = read<{ c: string }>(`SELECT DISTINCT connector c FROM listings ORDER BY 1`).map((r) => r.c);

  return (
    <>
      <PageTitle title="Discover" sub="Every posting VEYRO has seen, deduped by URL, newest first, and every company behind them." />
      <SectionTabs tabs={DISCOVER_TABS} active="/listings" />
      <Filters values={q} fields={[
        { name: 'q', type: 'search', placeholder: 'title or company' },
        { name: 'status', type: 'select', options: ['', 'new', 'seen', 'fit', 'maybe', 'skip', 'applied', 'stale', 'closed'] },
        { name: 'region', type: 'select', options: ['', 'india', 'remote', 'abroad'] },
        { name: 'connector', type: 'select', options: ['', ...connectors] },
      ]} />
      {rows.length === 0 ? <Empty>No listings match.</Empty> : (
        <Table>
          <THead><TR><TH>Seen</TH><TH>Company</TH><TH>Role</TH><TH>Where</TH><TH>Status</TH><TH>Why</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.seen)}</TD>
                <TD>{r.company}<div className="text-xs text-muted-foreground">{r.connector}</div></TD>
                <TD><a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">{r.title} <ExternalLink className="size-3" /></a></TD>
                <TD className="text-muted-foreground">{r.location} {r.region && <Badge variant="muted">{r.region}</Badge>}</TD>
                <TD><StatusBadge status={r.status} /> {r.score != null && <span className="text-xs text-primary">{r.score}</span>}</TD>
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
