import Link from 'next/link';
import { Back } from '@/components/flash';
import { PromptCard, type Prompt } from '@/components/prompt-card';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SignInChecklist } from '@/components/sign-in-checklist';
import { read } from '@/lib/db';
import { getProfileSchema } from '@/lib/connectors';
import { getLogins } from '@/lib/logins';
import { BLOCKED } from '@/lib/queries';
import { ago } from '@/lib/utils';
import { answerQuestion, setProfileValues } from '@/app/actions';

// Everything waiting on the user, most urgent first: a run's question, sign-ins, profile
// gaps, form questions the answer bank doesn't cover, applications that stopped.
// Returns null when nothing waits, so the Inbox can say so once.
export async function WaitingOnYou({ back }: { back: string }) {
  const prompts = read<Prompt>(`SELECT * FROM prompts WHERE status = 'waiting' ORDER BY created_at`);
  const questions = read<{ id: number; question: string; connector: string; created_at: string; url: string }>(
    `SELECT q.id, q.question, q.connector, q.created_at, l.url FROM open_questions q LEFT JOIN listings l ON l.id = q.listing_id WHERE q.answer IS NULL ORDER BY q.created_at DESC`);
  const [profile, loginsById] = await Promise.all([getProfileSchema(), getLogins()]);
  const gaps = profile.sections.map((s) => ({ ...s, fields: s.fields.filter((f) => f.state === 'ask') })).filter((s) => s.fields.length);
  const blocked = read<{ id: number; company: string; role: string; status: string; notes: string }>(
    `SELECT id, company_name AS company, role, status, notes FROM applications WHERE status IN ${BLOCKED} ORDER BY updated_at DESC LIMIT 50`);
  const logins = Object.values(loginsById);
  const signIn = logins.filter((l) => l.state !== 'in').length;
  if (!prompts.length && !questions.length && !gaps.length && !blocked.length && !signIn) return null;

  return (
    <div data-testid="waiting-on-you">
      {prompts.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-medium text-primary">A run is waiting for you ({prompts.length})</h2>
          <div className="space-y-3">{prompts.map((p) => <PromptCard key={p.id} p={p} back={back} />)}</div>
        </section>
      )}

      {signIn > 0 && <section className="mb-8"><SignInChecklist logins={logins} back={back} only="missing" /></section>}

      {gaps.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">Profile gaps ({profile.ask.length})</h2>
          <p className="mb-3 text-xs text-muted-foreground">What application forms ask for that VEYRO doesn&apos;t know yet. A form that needs one of these is skipped until it&apos;s filled. Fill what you can; blanks stay as they are.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            {gaps.map((s) => (
              <Card key={s.id} data-testid={`gaps-${s.title}`}>
                <CardHeader><CardTitle className="text-foreground">{s.title} ({s.fields.length})</CardTitle></CardHeader>
                <CardContent>
                  <form action={setProfileValues} className="space-y-2">
                    <Back to={back} />
                    {s.fields.map((f) => (
                      <label key={f.path} className="grid grid-cols-[minmax(8rem,14rem)_1fr] items-center gap-2 text-sm">
                        <span>{f.label}</span>
                        <Input name={`v:${f.path}`} aria-label={f.path} placeholder={f.hint ?? ''} className="h-8" />
                      </label>
                    ))}
                    <Button type="submit" size="sm">Save {s.title.toLowerCase()}</Button>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {questions.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">Questions forms asked that the answer bank doesn&apos;t cover ({questions.length})</h2>
          <p className="mb-3 text-xs text-muted-foreground">Answer once; it joins the answer bank and every later form uses it.</p>
          <div className="space-y-3">
            {questions.map((x) => (
              <Card key={x.id}>
                <CardContent className="pt-4">
                  <form action={answerQuestion} className="space-y-2">
                    <Back to={back} />
                    <input type="hidden" name="id" value={x.id} />
                    <div className="text-sm">“{x.question}” <span className="text-xs text-muted-foreground">{[x.connector, ago(x.created_at)].filter(Boolean).join(' · ')}</span> {x.url && <a href={x.url} target="_blank" rel="noreferrer" className="text-xs text-primary">the job</a>}</div>
                    <div className="flex gap-2">
                      <Input name="answer" aria-label="answer" required className="flex-1" />
                      <Button type="submit" size="sm">Add to answer bank</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {blocked.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Applications that need you ({blocked.length})</h2>
          <Card>
            <CardHeader><CardTitle>Finish these on the board yourself, or fill in what they need and let the next run retry them</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {blocked.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/applications/${a.id}`} className="hover:text-primary">{a.company} · <span className="text-muted-foreground">{a.role}</span></Link>
                  <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span className="max-w-md truncate" title={a.notes}>{a.notes}</span> <StatusBadge status={a.status} /></span>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
