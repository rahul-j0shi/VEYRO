import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { resetFlow, saveFlow } from '@/app/actions';
import { Back, backTo, Flash } from '@/components/flash';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Button } from '@/components/ui/button';
import { veyroJson } from '@/lib/cli';

type Flow = { flow: string; path: string; source: string; default: string; defaultText: string; yours: string | null };

export async function generateMetadata({ params }: { params: Promise<{ id: string; flow: string }> }) {
  const { id, flow } = await params;
  return { title: `${id}: ${flow} steps` };
}

export default async function FlowEditor({ params, searchParams }: { params: Promise<{ id: string; flow: string }>; searchParams: Search }) {
  const { id, flow } = await params;
  const q = await searchParams;
  if (!/^[a-z0-9-]+$/.test(id) || !/^[a-z0-9-]+$/.test(flow)) notFound();
  let f: Flow;
  try {
    f = await veyroJson<Flow>(['flows', 'show', id, flow]);
  } catch {
    notFound();
  }
  const back = backTo(`/boards/${id}/flows/${flow}`, q);
  return (
    <>
      <Link href={`/boards/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" /> Back to the board</Link>
      <PageTitle title={`${id}: ${flow} steps`} sub={f.yours ? 'Runs follow your version. Reset to go back to the default.' : 'Runs follow the default. Change it and save to use your own version on this board.'} />
      <Flash q={q} />
      <p className="mb-3 text-xs text-muted-foreground">
        These are the steps Claude follows on this board, in plain Markdown. Your version is saved in your profile folder
        (profile/flows/{id}/), never in the repo. VEYRO&apos;s limits, dry runs and the kill switch apply whatever the steps say.
      </p>
      <form action={saveFlow} className="space-y-3">
        <Back to={back} />
        <input type="hidden" name="connector" value={id} />
        <input type="hidden" name="flow" value={flow} />
        <textarea name="content" aria-label="flow steps" defaultValue={f.yours ?? f.defaultText} rows={28}
          className="w-full rounded-md border bg-background p-3 font-mono text-xs" />
        <div className="flex gap-2">
          <Button type="submit" size="sm">Save my version</Button>
        </div>
      </form>
      {f.yours && (
        <form action={resetFlow} className="mt-2">
          <Back to={back} />
          <input type="hidden" name="connector" value={id} />
          <input type="hidden" name="flow" value={flow} />
          <Button type="submit" size="sm" variant="outline" confirm="Delete my version and use the default?">Reset to default</Button>
        </form>
      )}
    </>
  );
}
