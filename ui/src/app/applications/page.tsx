import Link from 'next/link';
import { Empty, PageTitle } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { day } from '@/lib/utils';

// Applications are what was actually sent. Skips, dry runs and failed attempts live on the board pages;
// pick "all" (or a status) to see them here.
const SENT = `('Applied','Responded','Assessment','Interview','Offer','Hired','Rejected')`;
const STATUSES = ['', 'all', 'Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded', 'Evaluated',
  'NeedsInput', 'NeedsConsent', 'External', 'DryRun', 'Failed', 'SKIP', 'Submitting'];

type Row = { id: number; company: string; role: string; status: string; connector: string; channel: string; score: number; location: string; at: string };

export default async function Applications({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const where: string[] = [];
  const args: string[] = [];
  if (!q.status) where.push(`status IN ${SENT}`);
  else if (q.status !== 'all') { where.push('status = ?'); args.push(q.status); }
  if (q.q) { where.push('(company_name LIKE ? OR role LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.connector) { where.push('connector = ?'); args.push(q.connector); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pg = paging(q, count(`SELECT COUNT(*) n FROM applications ${w}`, ...args));
  const rows = read<Row>(`SELECT id, company_name AS company, role, status, connector, channel, score, location,
      COALESCE(applied_at, created_at) AS at FROM applications ${w}
      ORDER BY COALESCE(applied_at, created_at) DESC, id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const counts = read<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM applications WHERE status IN ${SENT} GROUP BY status ORDER BY n DESC`);

  return (
    <>
      <PageTitle title="Applications" sub={counts.map((c) => `${c.status} ${c.n}`).join(' · ') || 'The tracker.'} />
      <Filters values={q} fields={[
        { name: 'q', type: 'search', placeholder: 'company or role' },
        { name: 'status', type: 'select', options: STATUSES },
        { name: 'connector', type: 'select', options: ['', ...read<{ c: string }>(`SELECT DISTINCT connector c FROM applications WHERE connector IS NOT NULL ORDER BY 1`).map((r) => r.c)] },
      ]} />
      {rows.length === 0 ? <Empty>No applications match.</Empty> : (
        <Table>
          <THead><TR><TH>Date</TH><TH>Company</TH><TH>Role</TH><TH>Status</TH><TH>Via</TH><TH>Score</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="text-muted-foreground whitespace-nowrap">{day(r.at)}</TD>
                <TD><Link href={`/applications/${r.id}`} className="font-medium hover:text-primary">{r.company}</Link></TD>
                <TD>{r.role}<div className="text-xs text-muted-foreground">{r.location}</div></TD>
                <TD><StatusBadge status={r.status} /></TD>
                <TD className="text-muted-foreground">{r.connector ?? r.channel}</TD>
                <TD>{r.score ?? ''}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
