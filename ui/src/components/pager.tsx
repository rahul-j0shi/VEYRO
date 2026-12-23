import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button-variants';
import { cn } from '@/lib/utils';

export const PAGE_SIZE = 50;

// ?page=N (1-based); anything invalid is page 1.
export function paging(q: Record<string, string | undefined>, total: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const raw = Number.parseInt(q.page ?? '1', 10);
  const page = Number.isFinite(raw) ? Math.min(Math.max(1, raw), pages) : 1;
  return { page, pages, size, offset: (page - 1) * size, total };
}

function href(q: Record<string, string | undefined>, page: number) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v && !['page', 'ok', 'error'].includes(k)) p.set(k, v);
  if (page > 1) p.set('page', String(page));
  const s = p.toString();
  return s ? `?${s}` : '?';
}

export function Pager({ q, page, pages, size, total }: { q: Record<string, string | undefined> } & ReturnType<typeof paging>) {
  if (total === 0) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  const btn = (disabled: boolean) => cn(buttonVariants({ variant: 'outline', size: 'sm' }), disabled && 'pointer-events-none opacity-40');
  return (
    <nav aria-label="pagination" className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span data-testid="range">{from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}</span>
      <div className="flex items-center gap-2">
        <Link href={href(q, page - 1)} aria-disabled={page <= 1} className={btn(page <= 1)}><ChevronLeft className="size-4" /> Prev</Link>
        <span data-testid="page">Page {page} of {pages.toLocaleString()}</span>
        <Link href={href(q, page + 1)} aria-disabled={page >= pages} className={btn(page >= pages)}>Next <ChevronRight className="size-4" /></Link>
      </div>
    </nav>
  );
}
