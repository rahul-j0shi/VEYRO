import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { ClearFlash } from '@/components/clear-flash';

// Shows ?ok=... / ?error=... set by a server action after it ran.
export function Flash({ q }: { q: Record<string, string | undefined> }) {
  if (q.error) {
    return (
      <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> <span>{q.error.charAt(0).toUpperCase() + q.error.slice(1)}</span><ClearFlash />
      </div>
    );
  }
  if (q.ok) {
    return (
      <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> {q.ok}<ClearFlash />
      </div>
    );
  }
  return null;
}

// The current page, so an action can come back to it.
export function backTo(path: string, q: Record<string, string | undefined> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v && k !== 'ok' && k !== 'error') p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

export function Back({ to }: { to: string }) {
  return <input type="hidden" name="back" value={to} />;
}
