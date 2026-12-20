import Link from 'next/link';
import type { ReactNode } from 'react';
import { Inbox, Briefcase, FileText, Gauge, Mail, Play, Search, Settings, UserRound, BellRing } from 'lucide-react';
import { count } from '@/lib/db';

// Nine places. Listings and Companies live under Discover; connectors, budgets and checks under Settings.
const NAV = [
  { href: '/', label: 'Dashboard', icon: Gauge },
  { href: '/inbox', label: 'Inbox', icon: Inbox, badge: true },
  { href: '/runs', label: 'Runs', icon: Play },
  { href: '/applications', label: 'Applications', icon: Briefcase },
  { href: '/outreach', label: 'Outreach', icon: Mail },
  { href: '/listings', label: 'Discover', icon: Search },
  { href: '/resumes', label: 'Resumes', icon: FileText },
  { href: '/profile', label: 'Profile', icon: UserRound },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function needsYouCount() {
  try {
    return count(`SELECT COUNT(*) n FROM prompts WHERE status = 'waiting'`)
      + count(`SELECT COUNT(*) n FROM open_questions WHERE answer IS NULL`)
      + count(`SELECT COUNT(*) n FROM settings WHERE key LIKE 'login:%' AND value LIKE '%"state":"out"%'`);
  } catch {
    return 0;
  }
}

export function Shell({ children }: { children: ReactNode }) {
  const waiting = needsYouCount();
  let live = 0;
  try {
    live = count(`SELECT COUNT(*) n FROM prompts WHERE status = 'waiting'`);
  } catch {
    live = 0;
  }
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-52 shrink-0 border-r p-4 md:block">
        <Link href="/" className="mb-6 block text-lg font-bold tracking-[0.2em] text-primary">VEYRO</Link>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon, badge }) => (
            <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
              <Icon className="size-4" /> {label}
              {badge && waiting > 0 && <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">{waiting}</span>}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-3 overflow-x-auto border-b px-4 py-2 md:hidden">
          <span className="font-bold tracking-[0.2em] text-primary">VEYRO</span>
          {NAV.slice(1).map(({ href, label }) => (
            <Link key={href} href={href} className="whitespace-nowrap text-sm text-muted-foreground">{label}</Link>
          ))}
        </header>
        {live > 0 && (
          <Link href="/inbox" className="flex items-center gap-2 border-b border-primary/40 bg-primary/10 px-4 py-2 text-sm text-primary hover:bg-primary/15 md:px-6">
            <BellRing className="size-4" /> A run is waiting for you ({live}). Answer it in the Inbox.
          </Link>
        )}
        <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
      </div>
    </div>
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
        <Link key={href} href={href} className={`-mb-px border-b-2 px-3 py-2 text-sm ${href === active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</Link>
      ))}
    </nav>
  );
}

export const DISCOVER_TABS: [string, string][] = [['/listings', 'Listings'], ['/companies', 'Companies']];
export const SETTINGS_TABS: [string, string][] = [['/settings/setup', 'Setup'], ['/settings', 'Budgets & checks'], ['/boards', 'Connectors & sign-ins']];
