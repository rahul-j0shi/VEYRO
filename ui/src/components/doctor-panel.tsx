import { CheckCircle2, CircleAlert, CircleX, RefreshCw } from 'lucide-react';
import { checkChrome } from '@/app/actions';
import { Back } from '@/components/flash';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Check } from '@/lib/doctor';
import { ago } from '@/lib/utils';

const ICON = {
  ok: <CheckCircle2 className="size-4 text-success" />,
  warn: <CircleAlert className="size-4 text-primary" />,
  error: <CircleX className="size-4 text-destructive" />,
};

export function DoctorPanel({ checks, chrome, back }: { checks: Check[]; chrome: { ok: boolean; detail: string; at: string } | null; back: string }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Pre-flight checks</CardTitle>
        <form action={checkChrome}>
          <Back to={back} />
          <Button size="sm" variant="outline"><RefreshCw className="size-3.5" /> Check Chrome extension</Button>
        </form>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.id} className="flex gap-2">
              <span className="mt-0.5">{ICON[c.level]}</span>
              <div>
                <span className="font-medium">{c.label}</span> <span className="text-muted-foreground">{c.detail}</span>
                {c.fix && <div className="text-xs text-primary">Fix: {c.fix}</div>}
              </div>
            </li>
          ))}
          <li className="flex gap-2">
            <span className="mt-0.5">{chrome ? ICON[chrome.ok ? 'ok' : 'error'] : ICON.warn}</span>
            <div>
              <span className="font-medium">Claude in Chrome extension</span>{' '}
              <span className="text-muted-foreground">
                {chrome ? `${chrome.detail} (checked ${ago(chrome.at)})` : 'not checked yet'}
              </span>
              {chrome && !chrome.ok && (
                <div className="text-xs text-primary">Fix: install the Claude in Chrome extension, sign it in to the same Claude account as Claude Code, run <code>claude --chrome</code> once in a terminal, then Check again.</div>
              )}
              <div className="text-xs text-muted-foreground">Runs that use Chrome check this before they start. The first Chrome step of each run asks for your yes in the Inbox.</div>
            </div>
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}
