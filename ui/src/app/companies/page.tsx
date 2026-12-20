import Link from 'next/link';
import { Empty, PageTitle, SectionTabs, DISCOVER_TABS } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';

type Row = { id: number; name: string; source: string; batch: string; status: string; hiring: number; team: number; location: string; one_liner: string; fit: number; people: number; emails: number };

export default async function Companies({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const where: string[] = [];
  const args: string[] = [];
  if (q.q) { where.push('(c.name LIKE ? OR c.one_liner LIKE ? OR c.tags LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  if (q.source) { where.push('c.source = ?'); args.push(q.source); }
  if (q.hiring === 'yes') where.push('c.hiring = 1');
  if (q.emails === 'yes') where.push(`EXISTS (SELECT 1 FROM company_contacts x WHERE x.company_id = c.id AND x.status = 'found')`);
  if (q.fit === 'yes') where.push(`EXISTS (SELECT 1 FROM listings l WHERE l.company_id = c.id AND l.status = 'fit')`);
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = count(`SELECT COUNT(*) n FROM companies c ${w}`, ...args);
  const pg = paging(q, total);
  const rows = read<Row>(`SELECT c.id, c.name, c.source, c.yc_batch AS batch, c.yc_status AS status, c.hiring, c.team_size AS team,
      c.location, c.one_liner,
      (SELECT COUNT(*) FROM listings l WHERE l.company_id = c.id AND l.status = 'fit') AS fit,
      (SELECT COUNT(*) FROM people p WHERE p.company_id = c.id) AS people,
      (SELECT COUNT(*) FROM company_contacts x WHERE x.company_id = c.id AND x.status = 'found') AS emails
    FROM companies c ${w} ORDER BY emails > 0 DESC, fit DESC, c.hiring DESC, c.name, c.id LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);

  return (
    <>
      <PageTitle title="Discover" sub="The master sheet: YC directory, ATS boards and every employer seen." />
      <SectionTabs tabs={DISCOVER_TABS} active="/companies" />
      <Filters values={q} fields={[
        { name: 'q', type: 'search', placeholder: 'name, one-liner or tag' },
        { name: 'source', type: 'select', options: ['', 'yc', 'board', 'ats', 'manual'] },
        { name: 'hiring', type: 'select', options: [['', 'hiring: any'], ['yes', 'hiring now']] },
        { name: 'fit', type: 'select', options: [['', 'fit roles: any'], ['yes', 'has fit roles']] },
        { name: 'emails', type: 'select', options: [['', 'emails: any'], ['yes', 'has published emails']] },
      ]} />
      {rows.length === 0 ? <Empty>No companies match.</Empty> : (
        <Table>
          <THead><TR><TH>Company</TH><TH>What they do</TH><TH>YC</TH><TH>Team</TH><TH>Where</TH><TH>Fit roles</TH><TH>People</TH><TH>Emails</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD><Link href={`/companies/${r.id}`} className="font-medium hover:text-primary">{r.name}</Link> {r.hiring ? <Badge variant="success">hiring</Badge> : null}</TD>
                <TD className="max-w-sm text-xs text-muted-foreground">{r.one_liner}</TD>
                <TD className="text-muted-foreground">{r.batch}</TD>
                <TD className="text-muted-foreground">{r.team ?? ''}</TD>
                <TD className="text-muted-foreground">{r.location}</TD>
                <TD className={r.fit ? 'font-medium text-primary' : 'text-muted-foreground'}>{r.fit}</TD>
                <TD className="text-muted-foreground">{r.people}</TD>
                <TD className={r.emails ? 'font-medium text-primary' : 'text-muted-foreground'}>{r.emails}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
