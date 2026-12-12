import { one, read } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meta = one<{ mime: string; title: string; text: string | null }>('SELECT mime, title, content_text AS text FROM documents WHERE id = ?', Number(id));
  if (!meta) return new Response('not found', { status: 404 });
  if (meta.text !== null) {
    const type = meta.mime === 'text/html' ? 'text/html' : 'text/plain';
    return new Response(meta.text, { headers: { 'content-type': `${type}; charset=utf-8` } });
  }
  const [row] = read<{ b: Uint8Array }>('SELECT content_blob AS b FROM documents WHERE id = ?', Number(id));
  return new Response(Buffer.from(row.b), { headers: { 'content-type': meta.mime, 'content-disposition': `inline; filename="${meta.title.replace(/"/g, '')}"` } });
}
