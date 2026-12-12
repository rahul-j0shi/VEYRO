import Link from 'next/link';
import type { ReactNode } from 'react';
import { Briefcase, Building2, FileText, Gauge, ListChecks, Mail, Search } from 'lucide-react';

const NAV = [
  { href: '/', label: 'Dashboard', icon: Gauge },
  { href: '/queue', label: 'Queue', icon: ListChecks },
  { href: '/applications', label: 'Applications', icon: Briefcase },
  { href: '/listings', label: 'Listings', icon: Search },
  { href: '/companies', label: 'Companies', icon: Building2 },
  { href: '/outreach', label: 'Outreach', icon: Mail },
  { href: '/resumes', label: 'Resumes', icon: FileText },
];

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-52 shrink-0 border-r p-4 md:block">
        <Link href="/" className="mb-6 block text-lg font-bold tracking-[0.2em] text-primary">VEYRO</Link>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="flex items-center gap-3 overflow-x-auto border-b px-4 py-2 md:hidden">
          <span className="font-bold tracking-[0.2em] text-primary">VEYRO</span>
          {NAV.slice(1).map(({ href, label }) => (
            <Link key={href} href={href} className="text-sm text-muted-foreground whitespace-nowrap">{label}</Link>
          ))}
        </header>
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
