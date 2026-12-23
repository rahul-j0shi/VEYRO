import { CheckCircle2, CircleHelp, CircleX, ExternalLink, RefreshCw } from 'lucide-react';
import { checkSignIns, markSignedIn, markSignedOut } from '@/app/actions';
import { Back } from '@/components/flash';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Login } from '@/lib/logins';
import { ago } from '@/lib/utils';

const ICON = {
  in: <CheckCircle2 className="size-4 text-success" />,
  out: <CircleX className="size-4 text-destructive" />,
  unknown: <CircleHelp className="size-4 text-muted-foreground" />,
};

export function SignInBadge({ login }: { login?: Login }) {
  if (!login) return null;
  if (login.state === 'in') return <Badge variant="success" title={login.detail}>signed in</Badge>;
  if (login.state === 'out') return <Badge variant="danger" title={login.detail}>not signed in</Badge>;
  return <Badge variant="muted" title="Not checked yet: the run checks when it opens the board">sign-in not checked</Badge>;
}

// Sign in to <board> in Chrome, then mark it here. Signed-out boards are left out of Scan & Apply.
export function SignInRow({ login, back, compact = false }: { login: Login; back: string; compact?: boolean }) {
  return (
    <li className="flex flex-col gap-2 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4" data-testid={`signin-${login.id}`}>
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span className="mt-0.5 shrink-0">{ICON[login.state]}</span>
        <div className="min-w-0">
          <span className="font-medium">{login.label}</span>{' '}
          <span className="break-words text-xs text-muted-foreground">
            {login.state === 'unknown' ? 'not checked yet' : `${login.detail}${login.at ? ` · ${ago(login.at)}` : ''}${login.by ? ` · by ${login.by}` : ''}`}
          </span>
          {login.state === 'out' && !compact && <div className="text-xs text-destructive">Not signed in, so Scan &amp; Apply skips it.</div>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
        {login.loginUrl && login.state !== 'in' && (
          <a href={login.loginUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary">sign in <ExternalLink className="size-3 shrink-0" /></a>
        )}
        {login.state !== 'in' ? (
          <form action={markSignedIn}>
            <Back to={back} />
            <input type="hidden" name="board" value={login.id} />
            <input type="hidden" name="label" value={login.label} />
            <Button size="sm" variant="outline">I&apos;ve signed in</Button>
          </form>
        ) : (
          <form action={markSignedOut}>
            <Back to={back} />
            <input type="hidden" name="board" value={login.id} />
            <input type="hidden" name="label" value={login.label} />
            <Button size="sm" variant="ghost">Mark signed out</Button>
          </form>
        )}
        <form action={checkSignIns}>
          <Back to={back} />
          <input type="hidden" name="board" value={login.id} />
          <Button size="sm" variant="ghost" title="Check this board in your Chrome (a short Haiku run)" aria-label={`Check ${login.label} in Chrome`}><RefreshCw className="size-3.5" /></Button>
        </form>
      </div>
    </li>
  );
}

export function SignInChecklist({ logins, back, only }: { logins: Login[]; back: string; only?: 'missing' }) {
  const shown = only === 'missing' ? logins.filter((l) => l.state !== 'in') : logins;
  const done = logins.filter((l) => l.state === 'in').length;
  return (
    <Card data-testid="signin-checklist">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-foreground">Sign-in checklist <span className="text-xs font-normal text-muted-foreground">{done}/{logins.length} signed in</span></CardTitle>
        <form action={checkSignIns}>
          <Back to={back} />
          <Button size="sm" variant="outline" title="A short Haiku run opens each board's signed-in page in your Chrome. It asks for your yes in the Inbox first."><RefreshCw className="size-3.5" /> Check all in Chrome</Button>
        </form>
      </CardHeader>
      <CardContent>
        <p className="mb-1 text-xs text-muted-foreground">VEYRO never signs in for you. Sign in to each board in the Chrome the extension uses, then press &quot;I&apos;ve signed in&quot; or check it.</p>
        {shown.length === 0 ? <p className="text-sm text-muted-foreground">Signed in everywhere.</p> : (
          <ul className="divide-y text-sm">{shown.map((l) => <SignInRow key={l.id} login={l} back={back} />)}</ul>
        )}
      </CardContent>
    </Card>
  );
}
