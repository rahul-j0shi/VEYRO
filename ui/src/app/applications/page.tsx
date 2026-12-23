import Link from 'next/link';
import { Empty, PageTitle } from '@/components/shell';
import { dateRange, Filters, withBoard, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { statusLabel, statusOptions } from '@/lib/labels';
import { INTERVIEWING, SENT } from '@/lib/queries';
import { ago, day } from '@/lib/utils';

export const metadata = { title: 'Applications' };

// Applications are what was actually sent. Skips, dry runs and failed attempts live on the board pages;
// pick "any" (or a status) to see them here.
const STATUSES: [string, string][] = [['', 'status: sent'], ['all', 'status: any'], ['interviewing', 'interviewing'], ...statusOptions(['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded', 'Evaluated',
  'NeedsInput', 'NeedsConsent', 'External', 'DryRun', 'Failed', 'SKIP', 'Submitting'])];

type Row = { id: number; company: string; role: string; status: string; connector: string; channel: string; score: number | null; location: string; applied: string | null; created: string; updated: string; resume: string | null };

export default async function Applications({ searchParams }: { searchParams: Search }) {
  const q = withBoard(await searchParams);
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (!q.status) where.push(`a.status IN ${SENT}`);
  else if (q.status === 'interviewing') where.push(`a.status IN ${INTERVIEWING}`);
  else if (q.status !== 'all') { where.push('a.status = ?'); args.push(q.status); }
  if (q.q) { where.push('(a.company_name LIKE ? OR a.role LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.board) { where.push('a.connector = ?'); args.push(q.board); }
  if (q.resume) { where.push('v.slug = ?'); args.push(q.resume); }
  dateRange(where, args, 'COALESCE(a.applied_at, a.created_at)', q, 'applied');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = 'FROM applications a LEFT JOIN resume_variants v ON v.id = a.resume_variant_id';
  const pg = paging(q, count(`SELECT COUNT(*) n ${from} ${w}`, ...args));
  const rows = read<Row>(`SELECT a.id, a.company_name AS company, a.role, a.status, a.connector, a.channel, a.score, a.location,
      a.applied_at AS applied, a.created_at AS created, a.updated_at AS updated, v.slug AS resume ${from} ${w}
      ORDER BY COALESCE(a.applied_at, a.created_at) DESC, a.id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const counts = read<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM applications WHERE status IN ${SENT} GROUP BY status ORDER BY n DESC`);
  const boards = read<{ c: string }>(`SELECT DISTINCT connector c FROM applications WHERE connector IS NOT NULL ORDER BY 1`).map((r) => r.c);
  const resumes = read<{ s: string }>(`SELECT slug s FROM resume_variants ORDER BY 1`).map((r) => r.s);

  return (
    <>
      <PageTitle title="Applications" sub={counts.map((c) => `${c.n} ${statusLabel(c.status).toLowerCase()}`).join(' · ') || 'Everything you applied to, and what came of it.'} />
      <Filters values={q} fields={[
        { name: 'q', type: 'search', placeholder: 'company or role' },
        { name: 'board', type: 'select', options: ['', ...boards] },
        { name: 'status', type: 'select', options: STATUSES },
        { name: 'resume', type: 'select', options: ['', ...resumes] },
        { name: 'applied', type: 'daterange', label: 'Applied' },
      ]} />
      {rows.length === 0 ? <Empty>No applications match.</Empty> : (
        <Table>
          <THead><TR><TH>Date</TH><TH>Board</TH><TH>Company</TH><TH>Role</TH><TH>Status</TH><TH>Resume</TH><TH>Score</TH><TH>Last update</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.applied ?? r.created)}</TD>
                <TD className="text-muted-foreground">{r.connector ?? r.channel}</TD>
                <TD><Link href={`/applications/${r.id}`} className="font-medium hover:text-primary">{r.company}</Link></TD>
                <TD>{r.role}<div className="text-xs text-muted-foreground">{r.location}</div></TD>
                <TD><StatusBadge status={r.status} /></TD>
                <TD className="text-muted-foreground">{r.resume ?? ''}</TD>
                <TD>{r.score ?? ''}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{ago(r.updated)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
