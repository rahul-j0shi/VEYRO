import { OctagonX, Play } from 'lucide-react';
import { BudgetsForm, type BudgetRow } from '@/components/budgets-form';
import { DoctorPanel } from '@/components/doctor-panel';
import { Back, backTo, Flash } from '@/components/flash';
import { PageTitle, SectionTabs, SETTINGS_TABS } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { veyroJson } from '@/lib/cli';
import { one } from '@/lib/db';
import { doctorChecks } from '@/lib/doctor';
import { resumeAll, stopAll } from '../actions';

export const metadata = { title: 'Budgets & checks' };

export default async function Settings({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/settings');
  const kill = one<{ value: string }>(`SELECT value FROM settings WHERE key = 'kill'`);
  const [doc, { budgets, channels }] = await Promise.all([doctorChecks(), veyroJson<{ budgets: BudgetRow[]; channels: string[] }>(['budgets', '--json'])]);
  const boards = [...new Set(budgets.filter((r) => r.key === 'applications.per-day' && r.scope !== 'all boards').map((r) => r.scope))];

  return (
    <>
      <PageTitle title="Settings" sub="Every limit the gates enforce, with the value in force and where it comes from. Empty fields use veyro.config.yml or the default shown in grey." />
      <SectionTabs tabs={SETTINGS_TABS} active="/settings" />
      <Flash q={q} />
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <Card className={kill ? 'border-destructive/60' : ''}>
            <CardHeader><CardTitle>Kill switch</CardTitle></CardHeader>
            <CardContent>
              {kill ? (
                <form action={resumeAll} className="flex items-center justify-between gap-3 text-sm">
                  <Back to={back} />
                  <span><b className="text-destructive">On.</b> {kill.value}</span>
                  <Button size="sm"><Play className="size-4" /> Resume</Button>
                </form>
              ) : (
                <form action={stopAll} className="flex flex-wrap gap-2">
                  <Back to={back} />
                  <Input name="reason" aria-label="reason" placeholder="reason (optional)" className="h-8 flex-1" />
                  <Button size="sm" variant="destructive"><OctagonX className="size-4" /> Stop everything</Button>
                </form>
              )}
            </CardContent>
          </Card>
          <BudgetsForm rows={budgets} boards={boards} channels={channels} back={back} />
        </div>
        <DoctorPanel checks={doc.checks} chrome={doc.chrome} back={back} />
      </div>
    </>
  );
}
