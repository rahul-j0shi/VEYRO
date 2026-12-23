import { Download } from 'lucide-react';
import { Empty, PageTitle } from '@/components/shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button-variants';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { read } from '@/lib/db';
import { ago } from '@/lib/utils';

export const metadata = { title: 'Resumes' };

type Variant = { id: number; slug: string; label: string; ats: number; is_default: number; bytes: number; updated_at: string; keywords: string; sha: string };

export default function Resumes() {
  const variants = read<Variant>(`SELECT id, slug, label, ats_score AS ats, is_default, length(content_pdf) AS bytes, updated_at, keywords, pdf_sha256 AS sha FROM resume_variants ORDER BY is_default DESC, slug`);
  const sync = read<{ connector: string; slug: string; current: number; synced_at: string; file: string }>(
    `SELECT s.connector, v.slug, s.synced_sha256 = v.pdf_sha256 AS current, s.synced_at, s.filename_on_board AS file FROM board_resume_sync s JOIN resume_variants v ON v.id = s.resume_variant_id ORDER BY s.connector`);
  const used = read<{ slug: string; n: number }>(`SELECT v.slug, COUNT(*) n FROM applications a JOIN resume_variants v ON v.id = a.resume_variant_id GROUP BY v.slug`);
  const usedBy = Object.fromEntries(used.map((u) => [u.slug, u.n]));

  if (!variants.length) return <><PageTitle title="Resumes" /><Empty>No variants built. Run <code>node bin/veyro.mjs resume build</code>.</Empty></>;
  return (
    <>
      <PageTitle title="Resumes" sub={`${variants.length} fixed variant${variants.length === 1 ? '' : 's'}, rendered once from profile/resume/*.md and reused for every application.`} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        {variants.map((v) => (
          <Card key={v.id}>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="text-base text-foreground">{v.label} {v.is_default ? <Badge>default</Badge> : null}</CardTitle>
              <a href={`/api/resume/${v.slug}?download=1`} className={buttonVariants({ size: 'sm', variant: 'outline' })}><Download className="size-4" /> PDF</a>
            </CardHeader>
            <CardContent>
              <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>ATS <span className="font-medium text-primary">{v.ats ?? '?'}/100</span></span>
                <span>{Math.round(v.bytes / 1024)} KB</span>
                <span>built {ago(v.updated_at)}</span>
                <span>used in {usedBy[v.slug] ?? 0} application{usedBy[v.slug] === 1 ? '' : 's'}</span>
              </div>
              <iframe src={`/api/resume/${v.slug}?html`} title={v.label} className="h-[640px] w-full rounded border bg-white" />
              <div className="mt-2 text-xs text-muted-foreground">Picked for JDs mentioning: {(JSON.parse(v.keywords || '[]') as string[]).slice(0, 14).join(', ') || 'no keywords set'}</div>
            </CardContent>
          </Card>
        ))}
      </div>
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Resume on each board&apos;s profile</h2>
      {sync.length === 0 ? <Empty>No board recorded yet. Upload a variant on a board, then <code>node bin/veyro.mjs resume synced &lt;board&gt; &lt;slug&gt;</code>.</Empty> : (
        <Table>
          <THead><TR><TH>Board</TH><TH>Variant</TH><TH>State</TH><TH>Synced</TH></TR></THead>
          <TBody>
            {sync.map((s) => (
              <TR key={s.connector}>
                <TD>{s.connector}</TD><TD>{s.slug}<div className="text-xs text-muted-foreground">{s.file}</div></TD>
                <TD><StatusBadge status={s.current ? 'ok' : 'stale'} /></TD><TD className="text-muted-foreground">{ago(s.synced_at)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
