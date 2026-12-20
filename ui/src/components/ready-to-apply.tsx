import { ExternalLink } from 'lucide-react';
import { Empty } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';

type Row = { id: number; connector: string; company: string; title: string; location: string; region: string; priority: string; score: number; url: string; reason: string };

// Fit roles not applied to yet, newest first: what Scan & Apply works through.
export const QUEUE_WHERE = `l.status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`;

export async function ReadyToApply({ q }: { q: Awaited<Search> }) {
  const where = [QUEUE_WHERE];
  const args: string[] = [];
  if (q.region) { where.push('l.region = ?'); args.push(q.region); }
  if (q.connector) { where.push('l.connector = ?'); args.push(q.connector); }
  if (q.priority) { where.push('l.priority = ?'); args.push(q.priority); }
  const total = count(`SELECT COUNT(*) n FROM listings l WHERE ${where.join(' AND ')}`, ...args);
  const pg = paging(q, total);
  const rows = read<Row>(`SELECT l.id, l.connector, l.company_name AS company, l.title, l.location, l.region, l.priority,
      l.fit_score AS score, l.url, l.fit_reason AS reason FROM listings l WHERE ${where.join(' AND ')}
      ORDER BY COALESCE(substr(l.posted_at, 1, 10), substr(l.first_seen_at, 1, 10)) DESC, (l.priority = 'must_apply') DESC, l.fit_score DESC, l.id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const connectors = read<{ c: string }>(`SELECT DISTINCT connector c FROM listings WHERE status = 'fit' ORDER BY 1`).map((r) => r.c);

  return (
    <section data-testid="ready-to-apply">
      <h2 className="mb-1 text-sm font-medium text-primary">Ready to apply ({total})</h2>
      <p className="mb-3 text-xs text-muted-foreground">Fit roles not applied to yet, newest first. A Scan &amp; Apply run works through these.</p>
      <Filters values={q} fields={[
        { name: 'region', type: 'select', options: ['', 'india', 'remote', 'abroad'] },
        { name: 'connector', type: 'select', options: ['', ...connectors] },
        { name: 'priority', type: 'select', options: ['', 'must_apply', 'maybe', 'second_look', 'unread'] },
      ]} />
      {rows.length === 0 ? <Empty>Nothing ready. Start a Find run on Runs.</Empty> : (
        <Table>
          <THead><TR><TH>Score</TH><TH>Company</TH><TH>Role</TH><TH>Where</TH><TH>Source</TH><TH>Why</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium text-primary">{r.score ?? '—'}</TD>
                <TD>{r.company}</TD>
                <TD><a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">{r.title} <ExternalLink className="size-3" /></a></TD>
                <TD className="text-muted-foreground">{r.location}<div><Badge variant="muted">{r.region ?? '?'}</Badge> {r.priority === 'must_apply' && <Badge>must apply</Badge>}</div></TD>
                <TD className="text-muted-foreground">{r.connector}</TD>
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
