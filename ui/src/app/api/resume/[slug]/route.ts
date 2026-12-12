import { blob, one } from '@/lib/db';

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (new URL(req.url).searchParams.has('html')) {
    const html = one<{ h: string }>('SELECT content_html AS h FROM resume_variants WHERE slug = ?', slug)?.h;
    return html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('not built', { status: 404 });
  }
  const pdf = blob('SELECT content_pdf AS b FROM resume_variants WHERE slug = ?', slug);
  if (!pdf) return new Response('not built', { status: 404 });
  const label = one<{ label: string }>('SELECT label FROM resume_variants WHERE slug = ?', slug)?.label ?? slug;
  const download = new URL(req.url).searchParams.has('download');
  const name = `Resume-${label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"` },
  });
}
