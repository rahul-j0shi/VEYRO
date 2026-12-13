import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { PageTitle } from '@/components/shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { one, read } from '@/lib/db';

type Company = { id: number; name: string; website: string; yc_page: string; yc_batch: string; yc_status: string; team_size: number;
  location: string; one_liner: string; description: string; linkedin: string; tags: string };

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = one<Company>(`SELECT * FROM companies WHERE id = ?`, Number(id));
  if (!c) notFound();
  const people = read<{ id: number; name: string; title: string; linkedin: string; twitter: string; bio: string }>(
    `SELECT id, name, title, linkedin, twitter, bio FROM people WHERE company_id = ? ORDER BY name`, c.id);
  const listings = read<{ id: number; title: string; status: string; location: string; url: string; score: number }>(
    `SELECT id, title, status, location, url, fit_score AS score FROM listings WHERE company_id = ? ORDER BY status = 'fit' DESC, first_seen_at DESC LIMIT 100`, c.id);
  const apps = read<{ id: number; role: string; status: string }>(`SELECT id, role, status FROM applications WHERE company_name = ?`, c.name);
  const contacts = read<{ id: number; email: string; kind: string; person_name: string; person_title: string; source_kind: string; source_url: string; status: string; note: string }>(
    `SELECT id, email, kind, person_name, person_title, source_kind, source_url, status, note FROM company_contacts WHERE company_id = ? ORDER BY status, kind DESC, email`, c.id);
  const research = one<{ target_role: string; target_url: string; eligibility: string; fit_summary: string; evidence_json: string; crawled_at: string; researched_at: string }>(
    `SELECT * FROM company_research WHERE company_id = ?`, c.id);
  const evidence: { jd_asks: string; rahul_did: string; source: string }[] = research?.evidence_json ? JSON.parse(research.evidence_json) : [];
  const links = [['Website', c.website], ['YC', c.yc_page], ['LinkedIn', c.linkedin]].filter(([, u]) => u) as [string, string][];

  return (
    <>
      <PageTitle title={c.name} sub={[c.one_liner, c.yc_batch && `YC ${c.yc_batch}`, c.yc_status, c.team_size && `${c.team_size} people`, c.location].filter(Boolean).join(' · ')} />
      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        {links.map(([l, u]) => <a key={l} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary">{l} <ExternalLink className="size-3" /></a>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {research?.target_role && (
            <Card>
              <CardHeader><CardTitle>Research</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div><span className="text-muted-foreground">Target role: </span>{research.target_url ? <a href={research.target_url} target="_blank" rel="noreferrer" className="text-primary">{research.target_role}</a> : research.target_role}</div>
                {research.eligibility && <div><span className="text-muted-foreground">Who may apply (as posted): </span>{research.eligibility}</div>}
                {research.fit_summary && <div className="whitespace-pre-wrap">{research.fit_summary}</div>}
                {evidence.length > 0 && (
                  <Table>
                    <THead><TR><TH>The JD asks</TH><TH>Rahul has done</TH><TH>Source</TH></TR></THead>
                    <TBody>{evidence.map((e, i) => <TR key={i}><TD className="text-xs">{e.jd_asks}</TD><TD className="text-xs">{e.rahul_did}</TD><TD className="text-xs text-muted-foreground">{e.source}</TD></TR>)}</TBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
          <h2 className="text-sm font-medium text-muted-foreground">Roles</h2>
          <Table>
            <THead><TR><TH>Role</TH><TH>Where</TH><TH>Status</TH></TR></THead>
            <TBody>
              {listings.map((l) => (
                <TR key={l.id}>
                  <TD><a href={l.url} target="_blank" rel="noreferrer" className="hover:text-primary">{l.title}</a></TD>
                  <TD className="text-muted-foreground">{l.location}</TD>
                  <TD><StatusBadge status={l.status} /> {l.score != null && <span className="text-xs text-primary">{l.score}</span>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {c.description && <Card><CardHeader><CardTitle>About</CardTitle></CardHeader><CardContent className="whitespace-pre-wrap text-sm text-muted-foreground">{c.description}</CardContent></Card>}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Published emails ({contacts.filter((x) => x.status === 'found').length})</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {contacts.map((x) => (
                <div key={x.id} className={x.status === 'excluded' ? 'opacity-50' : ''}>
                  <div className="font-medium">{x.email} <span className="text-xs font-normal text-muted-foreground">{x.kind}{x.status === 'excluded' ? ' · excluded' : ''}</span></div>
                  {(x.person_name || x.person_title) && <div className="text-xs">{[x.person_name, x.person_title].filter(Boolean).join(' · ')}</div>}
                  <div className="text-xs"><a className="text-primary" href={x.source_url} target="_blank" rel="noreferrer">{x.source_kind}</a>{x.note ? <span className="text-muted-foreground"> · {x.note}</span> : null}</div>
                </div>
              ))}
              {contacts.length === 0 && <div className="text-muted-foreground">none found yet (veyro contacts crawl {c.id})</div>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>People ({people.length})</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {people.map((p) => (
                <div key={p.id}>
                  <div className="font-medium">{p.name} <span className="font-normal text-muted-foreground">{p.title}</span></div>
                  <div className="flex gap-3 text-xs">
                    {p.linkedin && <a className="text-primary" href={p.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
                    {p.twitter && <a className="text-primary" href={p.twitter} target="_blank" rel="noreferrer">X</a>}
                  </div>
                </div>
              ))}
              {people.length === 0 && <div className="text-muted-foreground">none recorded</div>}
            </CardContent>
          </Card>
          {apps.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Your applications</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">{apps.map((a) => <div key={a.id}><a href={`/applications/${a.id}`} className="hover:text-primary">{a.role}</a> <StatusBadge status={a.status} /></div>)}</CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
