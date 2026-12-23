import { Paperclip } from 'lucide-react';
import { Back, backTo, Flash } from '@/components/flash';
import { Empty, PageTitle } from '@/components/shell';
import { Filters, type Search } from '@/components/filters';
import { Pager, paging } from '@/components/pager';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { count, read } from '@/lib/db';
import { KIND, statusLabel, statusOptions } from '@/lib/labels';
import { OUTREACH_OPEN, OUTREACH_OUT } from '@/lib/queries';
import { day } from '@/lib/utils';
import { draftOutreach, sendOutreach } from '../actions';

export const metadata = { title: 'Outreach' };

type Row = { id: number; kind: string; status: string; name: string; target: string; subject: string; company: string; body: string;
  at: string; error: string; attachment: string; resume: string; url: string; sent: string | null; reader: string; risk: string | null };

const EMAIL = new Set(['email_application', 'email_referral', 'email_cold', 'follow_up']);
const EDITABLE = new Set(['needs_you', 'drafted', 'failed']);
// who reads a cold email, as the renderer wrote it (core/cold-email.mjs)
const READER = `CASE WHEN o.subject LIKE 'Please forward:%' THEN 'off-route' WHEN o.body_md LIKE 'Hey % team,%' THEN 'team' ELSE 'person' END`;
const READER_LABEL: Record<string, string> = { person: 'to a person', team: 'to a team inbox', 'off-route': 'asks to forward' };
const sentAt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default async function Outreach({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/outreach', q);
  const where: string[] = [];
  const args: string[] = [];
  if (q.status === 'open') where.push(`o.status IN ${OUTREACH_OPEN}`);
  else if (q.status === 'out') where.push(`o.status IN ${OUTREACH_OUT}`);
  else if (q.status) { where.push('o.status = ?'); args.push(q.status); }
  if (q.kind) { where.push('o.kind = ?'); args.push(q.kind); }
  if (q.q) { where.push('(c.name LIKE ? OR o.target_address LIKE ? OR o.target_name LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  if (q.to) { where.push(`${READER} = ?`); args.push(q.to); }
  if (q.risk) { where.push(q.risk === 'unchecked' ? 'o.risk IS NULL' : 'o.risk = ?'); if (q.risk !== 'unchecked') args.push(q.risk); }
  if (q.resume) { where.push(q.resume === 'none' ? 'o.resume_variant_id IS NULL' : 'v.slug = ?'); if (q.resume !== 'none') args.push(q.resume); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pg = paging(q, count(`SELECT COUNT(*) n FROM outreach o LEFT JOIN companies c ON c.id = o.company_id LEFT JOIN resume_variants v ON v.id = o.resume_variant_id ${w}`, ...args));
  const rows = read<Row>(`SELECT o.id, o.kind, o.status, o.target_name AS name, o.target_address AS target, o.subject, c.name AS company,
      o.body_md AS body, COALESCE(o.sent_at, o.created_at) AS at, o.error, o.attachment_name AS attachment, v.slug AS resume, l.url, o.sent_at AS sent, o.risk, ${READER} AS reader
    FROM outreach o LEFT JOIN companies c ON c.id = o.company_id LEFT JOIN resume_variants v ON v.id = o.resume_variant_id
    LEFT JOIN listings l ON l.id = o.listing_id ${w}
    ORDER BY (o.status IN ('needs_you','drafted','failed')) DESC, COALESCE(o.sent_at, o.created_at) DESC, o.id DESC LIMIT ? OFFSET ?`, ...args, pg.size, pg.offset);
  const counts = read<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM outreach GROUP BY status ORDER BY n DESC`);
  const variants = read<{ slug: string; label: string }>('SELECT slug, label FROM resume_variants ORDER BY is_default DESC');

  return (
    <>
      <PageTitle title="Outreach" sub={counts.map((c) => `${c.n} ${statusLabel(c.status)}`).join(' · ') || 'Emails, referral asks, LinkedIn notes and DMs.'} />
      <Flash q={q} />
      <Filters values={q} fields={[
        { name: 'status', type: 'select', options: ['', ['open', 'to write or send'], ['out', 'sent (mail and LinkedIn)'], ...statusOptions(['needs_you', 'drafted', 'sending', 'sent', 'invite_sent', 'dm_drafted', 'replied', 'bounced', 'failed', 'skipped'])] },
        { name: 'kind', type: 'select', options: ['', ...Object.entries(KIND)] },
        { name: 'to', type: 'select', options: ['', ['person', 'to: a person'], ['team', 'to: team inbox'], ['off-route', 'to: please-forward inbox']] },
        { name: 'resume', type: 'select', options: ['', ...variants.map((v) => [v.slug, `resume: ${v.label}`] as [string, string]), ['none', 'resume: none (portfolio)']] },
        { name: 'risk', type: 'select', options: ['', ['risky', 'address: risky'], ['verified', 'address: verified'], ['unchecked', 'address: unchecked']] },
        { name: 'q', type: 'search', placeholder: 'company or address' },
      ]} />
      {rows.length === 0 && counts.length > 0 ? <Empty>No outreach matches these filters.</Empty> : rows.length === 0 ? <Empty>No outreach yet. Apply runs collect leads from LinkedIn hiring posts; a Reach-out run (Runs page) writes and sends them.</Empty> : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="rounded-lg border bg-card p-4" data-testid="outreach-row">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{r.name ?? r.target} <span className="text-sm font-normal text-muted-foreground">{r.company ?? ''}</span></div>
                  <div className="text-xs text-muted-foreground">{[r.name ? r.target : '', day(r.at)].filter(Boolean).join(' · ')} {r.url && <a className="ml-1 text-primary" href={r.url} target="_blank" rel="noreferrer">source</a>}</div>
                </div>
                <div className="flex items-center gap-2">
                  {r.risk === 'risky' && <Badge variant="danger" title="The domain accepts any address; about half of these bounced">risky</Badge>}
                  {r.risk === 'verified' && <Badge variant="success" title="The mail server confirmed this mailbox exists">verified</Badge>}
                  {r.kind === 'email_cold' && <Badge variant="muted">{READER_LABEL[r.reader] ?? r.reader}</Badge>}
                  <Badge variant="muted">{KIND[r.kind] ?? r.kind}</Badge><StatusBadge status={r.status} />
                  {r.sent && ['sent', 'replied'].includes(r.status) && <span className="text-xs text-muted-foreground">{sentAt(r.sent)}</span>}
                </div>
              </div>
              {r.error && <div className="mt-2 text-xs text-destructive">{r.error}</div>}

              {EDITABLE.has(r.status) ? (
                <details className="mt-3" open={r.status === 'drafted'}>
                  <summary className="cursor-pointer text-sm text-primary">{r.status === 'needs_you' ? 'Write the message' : 'Edit, then send'}</summary>
                  <form action={draftOutreach} className="mt-3 space-y-2">
                    <Back to={back} />
                    <input type="hidden" name="id" value={r.id} />
                    {EMAIL.has(r.kind) && r.kind !== 'follow_up' && <Input name="subject" aria-label="subject" placeholder="Subject" defaultValue={r.subject ?? ''} className="w-full" />}
                    <Textarea name="body" aria-label="body" rows={10} defaultValue={r.status === 'needs_you' ? '' : r.body} placeholder={r.status === 'needs_you' ? `The lead (what the post said):\n\n${r.body}` : ''} required />
                    {EMAIL.has(r.kind) && (
                      <div className="flex items-center gap-2 text-sm">
                        <Paperclip className="size-4 text-muted-foreground" />
                        <Select name="resume" aria-label="resume" defaultValue={r.resume ?? ''} options={[['', 'no attachment'], ...variants.map((v) => [v.slug, `Resume: ${v.label}`] as [string, string])]} />
                      </div>
                    )}
                    <Button type="submit" size="sm" variant="outline">Save draft</Button>
                  </form>
                  {r.status === 'drafted' && EMAIL.has(r.kind) && (
                    <div className="mt-2 flex gap-2">
                      <form action={sendOutreach}>
                        <Back to={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="mode" value="send" />
                        <Button type="submit" size="sm" confirm={`Send to ${r.target}`}>Send now</Button>
                      </form>
                      <form action={sendOutreach}>
                        <Back to={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="mode" value="draft" />
                        <Button type="submit" size="sm" variant="outline">Save to Gmail drafts</Button>
                      </form>
                    </div>
                  )}
                  {r.status === 'drafted' && !EMAIL.has(r.kind) && (
                    <p className="mt-2 text-xs text-muted-foreground">LinkedIn notes and DMs are sent by a Reach-out run (Claude in Chrome).</p>
                  )}
                </details>
              ) : (
                <div className="mt-2 text-sm">
                  {r.subject && <div className="font-medium">{r.subject}</div>}
                  <div className="whitespace-pre-wrap text-muted-foreground">{r.body.slice(0, 600)}</div>
                  {r.attachment && <div className="mt-1 flex items-center gap-1 text-xs text-primary"><Paperclip className="size-3" /> {r.attachment}</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Pager q={q} {...pg} />
    </>
  );
}
