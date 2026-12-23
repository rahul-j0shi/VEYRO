import { ExternalLink } from 'lucide-react';
import { answerPrompt } from '@/app/actions';
import { Back } from '@/components/flash';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ago } from '@/lib/utils';

export type Prompt = { id: number; run_id: number | null; kind: string; text: string; connector: string | null; url: string | null; save_to: string | null; created_at: string };

// One thing a run is waiting on: a typed answer, "I did it" / "skip it", or a yes / no for a step.
export function PromptCard({ p, back }: { p: Prompt; back: string }) {
  return (
    <div className="rounded-lg border border-primary/50 bg-primary/5 p-4" data-testid="prompt">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge>{p.kind === 'action' ? 'do this' : p.kind === 'approval' ? 'needs your yes' : 'answer this'}</Badge>
        {p.connector && <Badge variant="muted">{p.connector}</Badge>}
        {p.run_id && <a href={`/runs/${p.run_id}`} className="hover:text-primary">run {p.run_id}</a>}
        <span>{ago(p.created_at)}</span>
        {p.save_to && <span>· your answer is saved to {p.save_to === 'bank' ? 'the answer bank' : `your profile (${p.save_to.slice(3)})`}</span>}
      </div>
      <p className="mb-3 text-sm">{p.text}</p>
      {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="mb-3 inline-flex items-center gap-1 text-xs text-primary">Open the page <ExternalLink className="size-3 shrink-0" /></a>}
      <div className="flex flex-wrap gap-2">
        {p.kind === 'question' && (
          <form action={answerPrompt} className="flex flex-1 gap-2">
            <Back to={back} />
            <input type="hidden" name="id" value={p.id} />
            <Input name="answer" aria-label="answer" placeholder="Your answer" required className="flex-1" />
            <Button type="submit" size="sm">Send</Button>
          </form>
        )}
        {p.kind === 'action' && (
          <form action={answerPrompt}>
            <Back to={back} />
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="status" value="done" />
            <Button type="submit" size="sm">Done, continue</Button>
          </form>
        )}
        {p.kind === 'approval' && (
          <form action={answerPrompt}>
            <Back to={back} />
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="kind" value="approval" />
            <input type="hidden" name="status" value="done" />
            <Button type="submit" size="sm">Allow</Button>
          </form>
        )}
        <form action={answerPrompt}>
          <Back to={back} />
          <input type="hidden" name="id" value={p.id} />
          {p.kind === 'approval' && <input type="hidden" name="kind" value="approval" />}
          <input type="hidden" name="status" value="skipped" />
          <Button type="submit" size="sm" variant="outline">{p.kind === 'approval' ? 'Say no' : 'Skip this'}</Button>
        </form>
      </div>
    </div>
  );
}
