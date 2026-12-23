import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { statusLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap', {
  variants: {
    variant: {
      default: 'border-transparent bg-primary/15 text-primary',
      outline: 'text-muted-foreground',
      success: 'border-transparent bg-success/15 text-success',
      danger: 'border-transparent bg-destructive/15 text-destructive',
      muted: 'border-transparent bg-muted text-muted-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...p }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...p} />;
}

const STATUS: Record<string, VariantProps<typeof badgeVariants>['variant']> = {
  Applied: 'default', Responded: 'success', Assessment: 'success', Interview: 'success', Offer: 'success', Hired: 'success',
  Rejected: 'danger', Failed: 'danger', Discarded: 'muted', SKIP: 'muted', DryRun: 'outline', Evaluated: 'outline',
  NeedsInput: 'danger', NeedsConsent: 'danger', External: 'outline', Submitting: 'default',
  fit: 'success', maybe: 'default', skip: 'muted', new: 'outline', seen: 'outline', applied: 'default', stale: 'muted', closed: 'muted',
  needs_you: 'danger', drafted: 'outline', sending: 'default', sent: 'success', invite_sent: 'success', dm_drafted: 'outline',
  failed: 'danger', skipped: 'muted', replied: 'success', bounced: 'danger',
  running: 'default', ok: 'success', partial: 'outline', paused: 'outline',
};

export function StatusBadge({ status }: { status: string | null | undefined }) {
  return <Badge variant={STATUS[status ?? ''] ?? 'outline'}>{statusLabel(status)}</Badge>;
}
