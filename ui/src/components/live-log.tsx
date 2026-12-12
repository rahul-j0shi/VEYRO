'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Event = { id: number; at: string; level: string; text: string };

const COLOR: Record<string, string> = {
  progress: 'text-foreground',
  info: 'text-muted-foreground',
  tool: 'text-muted-foreground/70',
  warn: 'text-primary',
  error: 'text-destructive',
  done: 'text-success',
};

// Polls /api/runs/<id> every 2s while the run is going; refreshes the page when it ends
// or when a prompt appears, so the server-rendered parts (status, prompts) catch up.
export function LiveLog({ runId, initial, running }: { runId: number; initial: Event[]; running: boolean }) {
  const [events, setEvents] = useState<Event[]>(initial);
  const [live, setLive] = useState(running);
  const [showTools, setShowTools] = useState(false);
  const last = useRef(initial.at(-1)?.id ?? 0);
  const prompts = useRef(-1);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!live) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/runs/${runId}?after=${last.current}`, { cache: 'no-store' });
      if (!r.ok) return;
      const data = await r.json();
      if (data.events.length) {
        last.current = data.events.at(-1).id;
        setEvents((e) => [...e, ...data.events]);
      }
      if (prompts.current !== -1 && data.prompts.length !== prompts.current) router.refresh();
      prompts.current = data.prompts.length;
      if (data.status !== 'running') {
        setLive(false);
        router.refresh();
      }
    }, 2000);
    return () => clearInterval(t);
  }, [live, runId, router]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [events.length]);

  const shown = showTools ? events : events.filter((e) => e.level !== 'tool');
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{live ? <span className="text-primary">● live</span> : 'finished'} · {events.length} events</span>
        <label className="flex items-center gap-1"><input type="checkbox" checked={showTools} onChange={(e) => setShowTools(e.target.checked)} /> show browser steps</label>
      </div>
      <div ref={box} data-testid="log" className="h-[480px] overflow-y-auto rounded-lg border bg-black p-3 font-mono text-xs leading-relaxed">
        {shown.map((e) => (
          <div key={e.id} className={COLOR[e.level] ?? ''}>
            <span className="mr-2 text-muted-foreground/60">{e.at.slice(11, 19)}</span>{e.text}
          </div>
        ))}
        {shown.length === 0 && <div className="text-muted-foreground">Waiting for the first event…</div>}
      </div>
    </div>
  );
}
