import { Back } from '@/components/flash';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { saveBudgets } from '@/app/actions';

export type BudgetRow = { key: string; scope: string; label: string; value: number | string | null; source: string };

// One input per budget value. Empty = use the config file / default (shown in grey, with
// where it comes from); "off" = no limit. Only changed values are saved.
function Cell({ r }: { r?: BudgetRow }) {
  if (!r) return <span className="text-muted-foreground">—</span>;
  const own = r.source === 'setting';
  const name = `${r.key}|${r.scope}`;
  return (
    <>
      <input type="hidden" name={`o|${name}`} value={own ? String(r.value ?? 'off') : ''} />
      <Input name={`b|${name}`} aria-label={`${r.key}:${r.scope}`} defaultValue={own ? String(r.value ?? 'off') : ''}
        placeholder={`${r.value ?? 'off'}`} title={`${r.label}: ${r.value ?? 'no limit'} (${r.source})`} className="h-8 w-24" />
    </>
  );
}

const BOARD_KEYS: [string, string][] = [
  ['applications.per-run', 'per run'], ['applications.per-day', 'per day'], ['applications.per-week', 'per week'], ['applications.min-gap-seconds', 'gap (s)'],
];
const CHANNEL_KEYS: [string, string][] = [
  ['outreach.per-day', 'per day'], ['outreach.per-hour', 'per hour'], ['outreach.min-gap-seconds', 'gap (s)'], ['outreach.jitter-seconds', 'jitter (s)'], ['outreach.quiet-hours', 'quiet hours'],
];
const CHANNEL_LABEL: Record<string, string> = { email: 'Email (Gmail)', linkedin_invite: 'LinkedIn invites', linkedin_dm: 'LinkedIn DMs' };

export function BudgetsForm({ rows, boards, channels, back }: { rows: BudgetRow[]; boards: string[]; channels: string[]; back: string }) {
  const at = (key: string, scope: string) => rows.find((r) => r.key === key && r.scope === scope);
  const global = rows.filter((r) => r.scope === 'global');
  return (
    <form action={saveBudgets} className="space-y-4" data-testid="budgets">
      <Back to={back} />
      <Card>
        <CardHeader><CardTitle>Across everything</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {global.map((r) => (
            <label key={r.key} className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
              <span className="text-muted-foreground">{r.label} <span className="text-xs">({r.source})</span></span>
              <Cell r={r} />
            </label>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Applications per board</CardTitle><p className="text-xs text-muted-foreground">The first row applies to every board without its own value. A board&apos;s own account limit (YC: 5 a week) shows as its default.</p></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Board</th>{BOARD_KEYS.map(([, l]) => <th key={l} className="py-1 pr-2">{l}</th>)}</tr></thead>
            <tbody>
              {['all boards', ...boards].map((b) => (
                <tr key={b} className={b === 'all boards' ? 'font-medium' : ''}>
                  <td className="py-1 pr-2">{b}</td>
                  {BOARD_KEYS.map(([k]) => <td key={k} className="py-1 pr-2"><Cell r={at(k, b)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Outreach cadence per channel</CardTitle><p className="text-xs text-muted-foreground">Keeps a personal mail account clear of rate limits: a daily and hourly cap, a gap plus random jitter between messages, and optional quiet hours like 22:00-08:00.</p></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Channel</th>{CHANNEL_KEYS.map(([, l]) => <th key={l} className="py-1 pr-2">{l}</th>)}</tr></thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c}>
                  <td className="py-1 pr-2">{CHANNEL_LABEL[c] ?? c}</td>
                  {CHANNEL_KEYS.map(([k]) => <td key={k} className="py-1 pr-2"><Cell r={at(k, c)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Button type="submit">Save budgets</Button>
    </form>
  );
}
