import { Empty, PageTitle } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, read } from '@/lib/db';
import { day } from '@/lib/utils';

type Row = { id: number; kind: string; status: string; name: string; target: string; subject: string; company: string; body: string; at: string; error: string; attachment: string };

export default async function Outreach({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const where: string[] = [];
  const args: string[] = [];
  if (q.status) { where.push('o.status = ?'); args.push(q.status); }
  if (q.kind) { where.push('o.kind = ?'); args.push(q.kind); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pg = paging(q, count(`SELECT COUNT(*) n FROM outreach o ${w}`, ...args));
  const rows = read<Row>(`SELECT o.id, o.kind, o.status, o.target_name AS name, o.target_address AS target, o.subject, c.name AS company,
      substr(o.body_md, 1, 280) AS body, COALESCE(o.sent_at, o.created_at) AS at, o.error, o.attachment_name AS attachment
    FROM outreach o LEFT JOIN companies c ON c.id = o.company_id ${w}
    ORDER BY COALESCE(o.sent_at, o.created_at) DESC, o.id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const counts = read<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM outreach GROUP BY status ORDER BY n DESC`);

  return (
    <>
      <PageTitle title="Outreach" sub={counts.map((c) => `${c.status} ${c.n}`).join(' · ') || 'Emails, referral asks, LinkedIn notes and DMs.'} />
      <Filters values={q} fields={[
        { name: 'status', type: 'select', options: ['', 'needs_you', 'drafted', 'sending', 'sent', 'invite_sent', 'dm_drafted', 'replied', 'failed', 'skipped'] },
        { name: 'kind', type: 'select', options: ['', 'email_application', 'email_referral', 'email_cold', 'follow_up', 'connect_note', 'dm_draft'] },
      ]} />
      {rows.length === 0 ? <Empty>No outreach yet. /veyro-apply collects leads; /veyro-reachout sends them.</Empty> : (
        <Table>
          <THead><TR><TH>When</TH><TH>To</TH><TH>Kind</TH><TH>Status</TH><TH>Message</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{day(r.at)}</TD>
                <TD>{r.name ?? r.target}<div className="text-xs text-muted-foreground">{r.company ?? ''} {r.name ? r.target : ''}</div></TD>
                <TD><Badge variant="muted">{r.kind}</Badge></TD>
                <TD><StatusBadge status={r.status} />{r.error && <div className="text-xs text-destructive">{r.error}</div>}</TD>
                <TD className="max-w-lg text-xs">
                  {r.subject && <div className="font-medium">{r.subject}</div>}
                  <div className="text-muted-foreground">{r.body}</div>
                  {r.attachment && <div className="mt-1 text-primary">📎 {r.attachment}</div>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
