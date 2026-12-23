'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BellRing, Briefcase, FileText, Gauge, Inbox, LoaderCircle, Mail, Play, Search, Settings, UserRound } from 'lucide-react';
import type { Status } from '@/lib/waiting';
import { cn } from '@/lib/utils';

// Nine places. Listings and Companies live under Discover; connectors, budgets and checks under Settings.
const NAV = [
  { href: '/', label: 'Dashboard', icon: Gauge, under: [] },
  { href: '/inbox', label: 'Inbox', icon: Inbox, under: [] },
  { href: '/runs', label: 'Runs', icon: Play, under: [] },
  { href: '/applications', label: 'Applications', icon: Briefcase, under: [] },
  { href: '/outreach', label: 'Outreach', icon: Mail, under: [] },
  { href: '/listings', label: 'Discover', icon: Search, under: ['/companies'] },
  { href: '/resumes', label: 'Resumes', icon: FileText, under: [] },
  { href: '/profile', label: 'Profile', icon: UserRound, under: [] },
  { href: '/settings', label: 'Settings', icon: Settings, under: ['/boards'] },
];
const isAt = (path: string, item: (typeof NAV)[number]) =>
  (item.href === '/' ? path === '/' : [item.href, ...item.under].some((h) => path === h || path.startsWith(`${h}/`)));

const StatusContext = createContext<Status>({ prompts: 0, waiting: 0, run: null });
const POLL_MS = 5000;

/**
 * Keeps the frame current. The layout renders once per visit, so without this the Inbox badge and the
 * "a run is waiting" banner would show what was true when the tab was opened.
 */
export function StatusProvider({ initial, children }: { initial: Status; children: ReactNode }) {
  const [status, setStatus] = useState(initial);
  const last = useRef(initial);
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/api/status', { cache: 'no-store' });
        if (!r.ok || stopped) return;
        const now: Status = await r.json();
        const before = last.current;
        last.current = now;
        setStatus(now);
        // a run started or ended, or something new waits: the page's own numbers are old too
        if (before.run?.id !== now.run?.id || before.waiting !== now.waiting || before.prompts !== now.prompts) router.refresh();
      } catch {
        // the UI server is restarting: the next poll tells
      }
    };
    poll();
    const t = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', poll);
    return () => {
      stopped = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [path, router]);
  return <StatusContext.Provider value={status}>{children}</StatusContext.Provider>;
}

function Pending() {
  return useLinkStatus().pending ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null;
}

export function Nav({ compact = false }: { compact?: boolean }) {
  const path = usePathname();
  const { waiting, run } = useContext(StatusContext);
  return (
    <nav aria-label="Main" className={compact ? 'flex items-center gap-1' : 'flex flex-col gap-1'}>
      {NAV.map((item) => {
        const { href, label, icon: Icon } = item;
        const here = isAt(path, item);
        return (
          <Link key={href} href={href} aria-current={here ? 'page' : undefined}
            className={cn('flex items-center gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-sm hover:bg-muted hover:text-foreground', here ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground')}>
            {!compact && <Icon className={cn('size-4 shrink-0', here && 'text-primary')} />} {label}
            <span className={cn('flex items-center gap-1.5', !compact && 'ml-auto')}>
              {!compact && <Pending />}
              {href === '/runs' && run && <span className="size-2 animate-pulse rounded-full bg-primary" title={`Run ${run.id} is running`} />}
              {href === '/inbox' && waiting > 0 && <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground" title={`${waiting} waiting on you`}>{waiting}</span>}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function WaitingBanner() {
  const { prompts, run } = useContext(StatusContext);
  const path = usePathname();
  if (!prompts || path === '/inbox' || path === `/runs/${run?.id}`) return null; // answered right there
  return (
    <Link href="/inbox" className="flex items-center gap-2 border-b border-primary/40 bg-primary/10 px-4 py-2 text-sm text-primary hover:bg-primary/15 md:px-6">
      <BellRing className="size-4 shrink-0" /> A run is waiting for you ({prompts}). Answer it in the Inbox.
    </Link>
  );
}
