import Link from 'next/link';
import { CheckCircle2, CircleAlert, CircleX, ExternalLink, RefreshCw } from 'lucide-react';
import { checkChrome } from '@/app/actions';
import { Back, backTo, Flash } from '@/components/flash';
import { PageTitle, SectionTabs, SETTINGS_TABS } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { doctorChecks, type Check } from '@/lib/doctor';

type Level = 'ok' | 'warn' | 'error';
const ICON: Record<Level, React.ReactNode> = {
  ok: <CheckCircle2 className="size-4 text-success" />,
  warn: <CircleAlert className="size-4 text-primary" />,
  error: <CircleX className="size-4 text-destructive" />,
};
const worst = (cs: (Check | undefined)[]): Level => {
  const ls = cs.filter(Boolean).map((c) => c!.level);
  if (!ls.length) return 'warn';
  return ls.includes('error') ? 'error' : ls.includes('warn') ? 'warn' : 'ok';
};

function Doc({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary">{children} <ExternalLink className="size-3 shrink-0" /></a>;
}

function Rows({ checks }: { checks: (Check | undefined)[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {checks.filter(Boolean).map((c) => (
        <li key={c!.id} className="flex gap-2">
          <span className="mt-0.5">{ICON[c!.level]}</span>
          <div>
            <span className="font-medium">{c!.label}</span> <span className="text-muted-foreground">{c!.detail}</span>
            {c!.fix && <div className="text-xs text-primary">{c!.fix}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Step({ n, title, level, children }: { n: number; title: string; level: Level; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 space-y-0">
        {ICON[level]}
        <CardTitle>{n}. {title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

export const metadata = { title: 'Setup' };

export default async function Setup({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/settings/setup');
  const doc = await doctorChecks();
  const c = (id: string) => doc.checks.find((x) => x.id === id);
  const ext: Check | undefined = doc.chrome
    ? { id: 'extension', label: 'Claude in Chrome extension', ok: doc.chrome.ok, level: doc.chrome.ok ? 'ok' : 'error', detail: doc.chrome.detail, fix: doc.chrome.ok ? null : 'Install the extension, sign it in to the same Claude account as Claude Code, run claude --chrome once in a terminal, then check again.' }
    : { id: 'extension', label: 'Claude in Chrome extension', ok: false, level: 'warn', detail: 'not checked yet', fix: null };

  return (
    <>
      <PageTitle title="Settings" sub="Everything VEYRO needs, in order. Each step turns green when it's done; a run checks the same things before it starts." />
      <SectionTabs tabs={SETTINGS_TABS} active="/settings/setup" />
      <Flash q={q} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Step n={1} title="Claude Code, signed in by you" level={worst([c('claude'), c('auth')])}>
          <Rows checks={[c('claude'), c('auth'), c('chrome-auth')]} />
          <p className="text-sm text-muted-foreground">
            VEYRO runs the official Claude Code on this computer with the sign-in you set up for it. It never asks for, reads or stores
            that sign-in. You can sign Claude Code in with a Claude account (<code>claude auth login</code>) or use an Anthropic API key
            (<code>ANTHROPIC_API_KEY</code>). Board flows use Claude in Chrome, which works only with a Claude account sign-in.
            How you use Claude Code is covered by Anthropic&apos;s terms, and following them is up to you.
          </p>
          <div className="flex flex-wrap gap-4 text-xs">
            <Doc href="https://code.claude.com/docs/en/setup">Install Claude Code</Doc>
            <Doc href="https://code.claude.com/docs/en/authentication">Sign-in options</Doc>
            <Doc href="https://code.claude.com/docs/en/legal-and-compliance">Anthropic&apos;s terms for Claude Code</Doc>
          </div>
        </Step>

        <Step n={2} title="Chrome and the Claude in Chrome extension" level={worst([c('chrome'), ext])}>
          <Rows checks={[c('chrome'), ext]} />
          <p className="text-sm text-muted-foreground">Only needed for the boards that run in your browser. Code flows (company career pages, public feeds, YC) work without it.</p>
          <div className="flex flex-wrap items-center gap-4">
            <form action={checkChrome}>
              <Back to={back} />
              <Button size="sm" variant="outline"><RefreshCw className="size-3.5" /> Check the extension</Button>
            </form>
            <span className="text-xs"><Doc href="https://code.claude.com/docs/en/chrome">Claude Code with Chrome</Doc></span>
          </div>
        </Step>

        <Step n={3} title="Your profile and resumes" level={worst([c('profile'), c('resumes'), c('ask')])}>
          <Rows checks={[c('profile'), c('ask'), c('resumes'), c('playwright')]} />
          <p className="text-sm"><Link href="/profile" className="text-primary">Open your profile</Link> · <Link href="/resumes" className="text-primary">Resumes</Link></p>
        </Step>

        <Step n={4} title="Boards you're signed in to" level="warn">
          <p className="text-sm text-muted-foreground">Sign in to each board in Chrome yourself; VEYRO never signs in for you. Then mark it on the checklist. Boards you aren&apos;t signed in to are left out of runs.</p>
          <p className="text-sm"><Link href="/boards" className="text-primary">Open the sign-in checklist</Link></p>
        </Step>

        <Step n={5} title="Gmail, for emails (optional)" level={c('gmail')?.ok ? 'ok' : 'warn'}>
          <Rows checks={[c('gmail')]} />
        </Step>

        <Step n={6} title="Your first run: a dry run" level={doc.ok ? 'ok' : 'warn'}>
          <p className="text-sm text-muted-foreground">A dry run fills forms but never presses the final Submit, so you can check the answers first. Runs start as dry runs until you untick it.</p>
          <p className="text-sm"><Link href="/runs" className="text-primary">Start a run</Link></p>
        </Step>
      </div>
    </>
  );
}
