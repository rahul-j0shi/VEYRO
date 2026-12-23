import { Fragment } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { PageTitle } from '@/components/shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { one, read } from '@/lib/db';
import { day } from '@/lib/utils';
import { setStatus } from '../../actions';
import { Back, Flash } from '@/components/flash';
import type { Search } from '@/components/filters';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: one<{ t: string }>(`SELECT company_name || ' · ' || role AS t FROM applications WHERE id = ?`, Number((await params).id))?.t ?? 'Application' };
}

const LIFECYCLE = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded'];

type App = { id: number; company: string; role: string; status: string; connector: string; channel: string; score: number; location: string;
  applied_at: string; interview_at: string; confirmation_text: string; answers_json: string; notes: string; url: string; jd: string; resume: string; listing_id: number };

export default async function Application({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  const a = one<App>(`SELECT a.id, a.company_name AS company, a.role, a.status, a.connector, a.channel, a.score, a.location, a.applied_at,
      a.interview_at, a.confirmation_text, a.answers_json, a.notes, l.url, l.jd_text AS jd, v.slug AS resume, a.listing_id
    FROM applications a LEFT JOIN listings l ON l.id = a.listing_id LEFT JOIN resume_variants v ON v.id = a.resume_variant_id
    WHERE a.id = ?`, Number(id));
  if (!a) notFound();
  const events = read<{ status: string; note: string; at: string }>(`SELECT status, note, at FROM application_events WHERE application_id = ? ORDER BY at`, a.id);
  const docs = read<{ id: number; kind: string; title: string; mime: string }>(`SELECT id, kind, title, mime FROM documents WHERE application_id = ? ORDER BY id`, a.id);
  const answers = a.answers_json ? (JSON.parse(a.answers_json) as Record<string, string>) : null;

  return (
    <>
      <Link href="/applications" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" /> All applications</Link>
      <PageTitle title={`${a.company} · ${a.role}`} sub={[a.location, a.connector ?? a.channel, a.score ? `score ${a.score}` : ''].filter(Boolean).join(' · ')}>
        <StatusBadge status={a.status} />
      </PageTitle>
      <Flash q={q} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {a.url && <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">Posting <ExternalLink className="size-3 shrink-0" /></a>}
          {a.confirmation_text && (
            <Card><CardHeader><CardTitle>Board confirmation</CardTitle></CardHeader><CardContent className="text-sm">{a.confirmation_text}</CardContent></Card>
          )}
          {answers && (
            <Card>
              <CardHeader><CardTitle>{a.status === 'DryRun' ? 'Answers filled in (dry run, not sent)' : 'Answers sent'}</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm md:grid-cols-[auto_1fr]">
                  {Object.entries(answers).map(([k, v]) => (
                    <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd>{String(v)}</dd></Fragment>
                  ))}
                </dl>
              </CardContent>
            </Card>
          )}
          {a.notes && <Card><CardHeader><CardTitle>Notes</CardTitle></CardHeader><CardContent className="text-sm">{a.notes}</CardContent></Card>}
          {a.jd && (
            <Card>
              <CardHeader><CardTitle>Job description (archived)</CardTitle></CardHeader>
              <CardContent><pre className="max-h-96 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{a.jd}</pre></CardContent>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Update status</CardTitle></CardHeader>
            <CardContent>
              <form action={setStatus} className="flex flex-col gap-2">
                <Back to={`/applications/${a.id}`} />
                <input type="hidden" name="id" value={a.id} />
                {/* starts on what it is now, so Save alone never moves it */}
                <Select key={a.status} name="status" aria-label="status" defaultValue={LIFECYCLE.includes(a.status) ? a.status : 'Discarded'} options={LIFECYCLE} />
                <Input name="note" aria-label="note" placeholder="note (e.g. round 1, Thu 3pm)" />
                <Button type="submit" size="sm">Save</Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>History</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-1 text-sm">{events.map((e, i) => <li key={i}><span className="text-muted-foreground">{day(e.at)}</span> <StatusBadge status={e.status} /> {e.note}</li>)}</ol>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Files</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {a.resume && <div>Resume: <Link className="text-primary" href={`/api/resume/${a.resume}`} target="_blank">{a.resume}</Link></div>}
              {docs.map((d) => (
                <div key={d.id}>
                  {d.mime.startsWith('image/') ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/doc/${d.id}`} alt={d.title} className="rounded border" />
                  ) : (
                    <Link className="text-primary" href={`/api/doc/${d.id}`} target="_blank">{d.kind}: {d.title}</Link>
                  )}
                </div>
              ))}
              {!a.resume && docs.length === 0 && <div className="text-muted-foreground">none</div>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
