import { OctagonX, Play } from 'lucide-react';
import { DoctorPanel } from '@/components/doctor-panel';
import { Back, backTo, Flash } from '@/components/flash';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { one, read } from '@/lib/db';
import { doctorChecks } from '@/lib/doctor';
import { resumeAll, saveSettings, stopAll } from '../actions';

const BOARDS = ['naukri', 'linkedin', 'instahyre', 'wellfound', 'yc', 'foundit', 'indeed', 'glassdoor', 'hirist', 'hackajob', 'cutshort', 'shine', 'uplers', 'arc', 'ats'];

function Field({ name, label, def, values }: { name: string; label: string; def: number | string; values: Record<string, string> }) {
  return (
    <label className="grid grid-cols-[1fr_6rem] items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input name={name} aria-label={name} inputMode="numeric" defaultValue={values[name] ?? ''} placeholder={String(def)} className="h-8" />
    </label>
  );
}

export default async function Settings({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/settings');
  const values = Object.fromEntries(read<{ key: string; value: string }>('SELECT key, value FROM settings').map((r) => [r.key, r.value]));
  const kill = one<{ value: string }>(`SELECT value FROM settings WHERE key = 'kill'`);
  const doc = await doctorChecks();

  return (
    <>
      <PageTitle title="Settings" sub="Limits the gates enforce on every run. Empty fields use the default shown in grey." />
      <Flash q={q} />
      <div className="grid gap-4 lg:grid-cols-2">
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
                <form action={stopAll} className="flex gap-2">
                  <Back to={back} />
                  <Input name="reason" aria-label="reason" placeholder="reason (optional)" className="h-8 flex-1" />
                  <Button size="sm" variant="destructive"><OctagonX className="size-4" /> Stop everything</Button>
                </form>
              )}
            </CardContent>
          </Card>

          <form action={saveSettings} className="space-y-4">
            <Back to={back} />
            <Card>
              <CardHeader><CardTitle>Applications</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Field name="cap_per_day" label="Max per board per 24 h" def={30} values={values} />
                <Field name="min_gap_seconds" label="Seconds between submits on a board" def={15} values={values} />
                <p className="pt-2 text-xs text-muted-foreground">Per-board daily cap (overrides the one above):</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {BOARDS.map((b) => <Field key={b} name={`cap_per_day:${b}`} label={b} def="—" values={values} />)}
                </div>
                <p className="pt-1 text-xs text-muted-foreground">The per-run cap is set when you start a run.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Outreach</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Field name="cap_per_day:email" label="Emails per 24 h" def={20} values={values} />
                <Field name="min_gap_seconds:email" label="Seconds between emails" def={45} values={values} />
                <Field name="cap_per_day:linkedin_invite" label="LinkedIn invites per 24 h" def={15} values={values} />
                <Field name="min_gap_seconds:linkedin_invite" label="Seconds between invites" def={20} values={values} />
                <Field name="cap_per_day:linkedin_dm" label="LinkedIn DMs per 24 h" def={15} values={values} />
              </CardContent>
            </Card>
            <Button type="submit">Save settings</Button>
          </form>
        </div>
        <DoctorPanel checks={doc.checks} chrome={doc.chrome} back={back} />
      </div>
    </>
  );
}
