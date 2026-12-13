import { Play, RefreshCw, ScanSearch } from 'lucide-react';
import { startRun } from '@/app/actions';
import { Back } from '@/components/flash';
import { Button } from '@/components/ui/button';

const CODE_FIND = new Set(['ats', 'yc']);

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

/**
 * Job boards: one "Scan & Apply" pass (each job is read once).
 * Company pages and YC: "Refresh" (code scan + Haiku triage) and "Apply" from the queue.
 * List-only sources: "Scan".
 */
export function BoardActions({ id, back, canApply, busy, signedOut = false }: { id: string; back: string; canApply: boolean; busy: boolean; signedOut?: boolean }) {
  const code = CODE_FIND.has(id);
  const apply = (label: string, title: string) => (
    <form action={startRun} className="flex items-center gap-2">
      <Back to={back} />
      <Hidden name="pipeline" value="apply" />
      <Hidden name="boards" value={id} />
      <Hidden name="cap" value="10" />
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="dryRun" defaultChecked /> dry run</label>
      <Button type="submit" size="sm" disabled={busy || signedOut} title={signedOut ? 'Not signed in: sign in to it in Chrome, then press "I\'ve signed in"' : title}><Play className="size-3.5" /> {label}</Button>
    </form>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {code && (
        <form action={startRun}>
          <Back to={back} />
          <Hidden name="pipeline" value="find" />
          <Hidden name="connector" value={id} />
          <Hidden name="triage" value="on" />
          <Button type="submit" size="sm" variant="outline" title="Fetch new roles with code, then triage them on Haiku"><RefreshCw className="size-3.5" /> Refresh</Button>
        </form>
      )}
      {!code && !canApply && (
        <form action={startRun}>
          <Back to={back} />
          <Hidden name="pipeline" value="find" />
          <Hidden name="connector" value={id} />
          <Button type="submit" size="sm" variant="outline" disabled={busy} title="Claude in Chrome searches it and records the roles worth applying to"><ScanSearch className="size-3.5" /> Scan</Button>
        </form>
      )}
      {canApply && apply(code ? 'Apply' : 'Scan & Apply', code
        ? 'Apply to the roles queued for this source'
        : 'One pass: search the board, keep what fits your rules, apply to it. Each job is read once.')}
      {canApply && signedOut && <span className="basis-full text-right text-xs text-destructive" data-testid="signed-out-note">Not signed in, so it can&apos;t {code ? 'apply' : 'scan & apply'}.</span>}
    </div>
  );
}
