import Link from 'next/link';
import type { ReactNode } from 'react';
import { Nav, StatusProvider, WaitingBanner } from '@/components/frame';
import { dbExists } from '@/lib/db';
import { getStatus, type Status } from '@/lib/waiting';

export async function Shell({ children }: { children: ReactNode }) {
  const initial: Status = dbExists() ? await getStatus().catch(() => ({ prompts: 0, waiting: 0, run: null })) : { prompts: 0, waiting: 0, run: null };
  return (
    <StatusProvider initial={initial}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-52 shrink-0 overflow-y-auto border-r p-4 md:block">
          <Link href="/" className="mb-6 block text-lg font-bold tracking-[0.2em] text-primary">VEYRO</Link>
          <Nav />
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center gap-3 overflow-x-auto border-b px-4 py-2 md:hidden">
            <Link href="/" className="font-bold tracking-[0.2em] text-primary">VEYRO</Link>
            <Nav compact />
          </header>
          <WaitingBanner />
          <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
        </div>
      </div>
    </StatusProvider>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{children}</div>;
}

// Tabs shared by pages that live under one nav item (Discover, Settings).
export function SectionTabs({ tabs, active }: { tabs: [string, string][]; active: string }) {
  return (
    <nav className="mb-5 flex flex-wrap gap-1 border-b">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === active ? 'page' : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm ${href === active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</Link>
      ))}
    </nav>
  );
}

export const DISCOVER_TABS: [string, string][] = [['/listings', 'Listings'], ['/companies', 'Companies']];
export const SETTINGS_TABS: [string, string][] = [['/settings/setup', 'Setup'], ['/settings', 'Budgets & checks'], ['/boards', 'Connectors & sign-ins']];
