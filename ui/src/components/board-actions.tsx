import { Play, ScanSearch } from 'lucide-react';
import { startRun } from '@/app/actions';
import { Back } from '@/components/flash';
import { Button } from '@/components/ui/button';

const CODE_FIND = new Set(['ats', 'yc']);

// Scan (find + judge, never applies) and Apply buttons for one board.
export function BoardActions({ id, back, canApply, busy }: { id: string; back: string; canApply: boolean; busy: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={startRun}>
        <Back to={back} />
        <input type="hidden" name="pipeline" value="find" />
        <input type="hidden" name="connector" value={id} />
        <input type="hidden" name="triage" value="on" />
        <Button type="submit" size="sm" variant="outline" disabled={busy && !CODE_FIND.has(id)} title={CODE_FIND.has(id) ? 'Scan with code, then triage new roles on Haiku' : 'Claude in Chrome searches the board, reads each JD and keeps only roles worth applying to'}>
          <ScanSearch className="size-3.5" /> Scan
        </Button>
      </form>
      {canApply && (
        <form action={startRun} className="flex items-center gap-2">
          <Back to={back} />
          <input type="hidden" name="pipeline" value="apply" />
          <input type="hidden" name="boards" value={id} />
          <input type="hidden" name="cap" value="10" />
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="dryRun" defaultChecked /> dry run</label>
          <Button type="submit" size="sm" disabled={busy}><Play className="size-3.5" /> Apply</Button>
        </form>
      )}
    </div>
  );
}
