import Link from 'next/link';
import { OctagonX, Play } from 'lucide-react';
import { Empty, PageTitle } from '@/components/shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { count, one, read } from '@/lib/db';
import { pipelineLabel } from '@/lib/labels';
import { INTERVIEWING, OUTREACH_OPEN, OUTREACH_OUT, parentOf, QUEUE_WHERE, SENT } from '@/lib/queries';
import { ago } from '@/lib/utils';
import { getStatus } from '@/lib/waiting';
import { resumeAll, stopAll } from './actions';
import { Back, Flash } from '@/components/flash';
import type { Search } from '@/components/filters';

function Stat({ label, value, href, hint }: { label: string; value: number | string; href?: string; hint?: string }) {
  const body = (
    <Card className="h-full transition-colors hover:border-primary/50">
      <CardHeader><CardTitle>{label}</CardTitle></CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function Dashboard({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const kill = one<{ value: string }>(`SELECT value FROM settings WHERE key = 'kill'`);
  const since7 = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const queue = count(`SELECT COUNT(*) n FROM listings l WHERE ${QUEUE_WHERE}`);
  const applied = count(`SELECT COUNT(*) n FROM applications WHERE status IN ${SENT}`);
  const applied7 = count(`SELECT COUNT(*) n FROM applications WHERE status IN ${SENT} AND applied_at >= ?`, since7);
  const interviewing = count(`SELECT COUNT(*) n FROM applications WHERE status IN ${INTERVIEWING}`);
  const { waiting } = await getStatus();
  const leads = count(`SELECT COUNT(*) n FROM outreach WHERE status IN ${OUTREACH_OPEN}`);
  const sent = count(`SELECT COUNT(*) n FROM outreach WHERE status IN ${OUTREACH_OUT}`);
  const listings = count(`SELECT COUNT(*) n FROM listings`);
  const companies = count(`SELECT COUNT(*) n FROM companies`);

  const pending = read<{ id: number; company: string; role: string; connector: string; created_at: string }>(
    `SELECT id, company_name AS company, role, connector, created_at FROM applications WHERE status = 'Submitting' ORDER BY created_at`);
  const questions = read<{ id: number; question: string; connector: string }>(`SELECT id, question, connector FROM open_questions WHERE answer IS NULL ORDER BY id DESC LIMIT 8`);
  const runs = read<{ id: number; pipeline: string; connector: string; status: string; started_at: string; dry_run: number }>(
    `SELECT id, pipeline, connector, status, started_at, dry_run FROM runs r WHERE ${parentOf('r')} IS NULL ORDER BY id DESC LIMIT 8`);
  const recent = read<{ id: number; company: string; role: string; status: string; connector: string; at: string }>(
    `SELECT id, company_name AS company, role, status, connector, COALESCE(applied_at, updated_at) AS at FROM applications WHERE status IN ${SENT} ORDER BY COALESCE(applied_at, updated_at) DESC LIMIT 8`);

  return (
    <>
      <PageTitle title="Dashboard" sub="Where your search stands: what is ready, what went out, and what needs you." />
      <Flash q={q} />

      <Card className={kill ? 'mb-6 border-destructive/60' : 'mb-6'}>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
          {kill ? (
            <>
              <div className="text-sm"><span className="font-medium text-destructive">Stopped.</span> No application or message goes out: {kill.value}</div>
              <form action={resumeAll}><Back to="/" /><Button size="sm"><Play className="size-4" /> Resume</Button></form>
            </>
          ) : (
            <>
              <div className="text-sm text-muted-foreground">Kill switch: flows can submit and send within their caps.</div>
              <form action={stopAll} className="flex flex-wrap gap-2">
                <Back to="/" />
                <Input name="reason" aria-label="reason" placeholder="reason (optional)" className="h-8 w-48" />
                <Button size="sm" variant="destructive"><OctagonX className="size-4" /> Stop everything</Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ready to apply" value={queue} href="/inbox" hint="fit, not applied yet" />
        <Stat label="Applied" value={applied} href="/applications" hint={`${applied7} in the last 7 days`} />
        <Stat label="Interviewing" value={interviewing} href="/applications?status=interviewing" hint="assessment, interview or offer" />
        <Stat label="Needs you" value={waiting} href="/inbox" hint="questions, blocked forms, sign-ins" />
        <Stat label="Outreach leads" value={leads} href="/outreach?status=open" hint="to write or send" />
        <Stat label="Outreach sent" value={sent} href="/outreach?status=out" />
        <Stat label="Listings seen" value={listings.toLocaleString()} href="/listings" />
        <Stat label="Companies" value={companies.toLocaleString()} href="/companies" />
      </div>

      {pending.length > 0 && (
        <Card className="mb-6 border-primary/60">
          <CardHeader><CardTitle className="text-primary">Claimed but not confirmed ({pending.length})</CardTitle></CardHeader>
          <CardContent className="text-sm">
            A run stopped between Submit and confirm. The next /veyro-apply run checks each one on the board first.
            <ul className="mt-2 list-disc pl-5">{pending.map((p) => <li key={p.id}>{p.company} · {p.role} ({p.connector}, {ago(p.created_at)})</li>)}</ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Latest applications</h2>
          {recent.length === 0 ? <Empty>Nothing sent yet. Start a Scan &amp; Apply run on <Link href="/runs" className="text-primary">Runs</Link>.</Empty> : <Table>
            <THead><TR><TH>Company</TH><TH>Role</TH><TH>Status</TH><TH>When</TH></TR></THead>
            <TBody>
              {recent.map((r) => (
                <TR key={r.id}>
                  <TD><Link className="hover:text-primary" href={`/applications/${r.id}`}>{r.company}</Link></TD>
                  <TD className="text-muted-foreground">{r.role}</TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{ago(r.at)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>}
        </section>
        <section>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Latest runs</h2>
          {runs.length === 0 ? <Empty>No runs yet.</Empty> : <Table>
            <THead><TR><TH>#</TH><TH>What</TH><TH>Status</TH><TH>Started</TH></TR></THead>
            <TBody>
              {runs.map((r) => (
                <TR key={r.id}>
                  <TD><Link href={`/runs/${r.id}`} className="text-primary">{r.id}</Link></TD>
                  <TD><Link href={`/runs/${r.id}`} className="hover:text-primary">{pipelineLabel(r.pipeline)}{r.connector ? ` · ${r.connector}` : ''}{r.dry_run ? ' · dry run' : ''}</Link></TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{ago(r.started_at)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>}
          {questions.length > 0 && (
            <>
              <h2 className="mb-2 mt-6 text-sm font-medium text-muted-foreground">Questions the answer bank doesn't cover</h2>
              <ul className="space-y-1 text-sm">{questions.map((q) => <li key={q.id}>“{q.question}” {q.connector && <span className="text-muted-foreground">({q.connector})</span>}</li>)}</ul>
              <Link href="/inbox" className="mt-2 inline-block text-xs text-primary">Answer them in the Inbox →</Link>
            </>
          )}
        </section>
      </div>
    </>
  );
}
