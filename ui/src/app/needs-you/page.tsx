import Link from 'next/link';
import { Back, backTo, Flash } from '@/components/flash';
import { PromptCard, type Prompt } from '@/components/prompt-card';
import { Empty, PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { veyroJson } from '@/lib/cli';
import { read } from '@/lib/db';
import { ago } from '@/lib/utils';
import { answerQuestion, setProfileValues } from '../actions';
import { fieldGroup, fieldLabel } from '@/lib/fields';
import { SignInChecklist } from '@/components/sign-in-checklist';
import { getLogins } from '@/lib/logins';

export default async function NeedsYou({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/needs-you', q);
  const prompts = read<Prompt>(`SELECT * FROM prompts WHERE status = 'waiting' ORDER BY created_at`);
  const questions = read<{ id: number; question: string; connector: string; created_at: string; url: string }>(
    `SELECT q.id, q.question, q.connector, q.created_at, l.url FROM open_questions q LEFT JOIN listings l ON l.id = q.listing_id WHERE q.answer IS NULL ORDER BY q.created_at DESC`);
  const me = await veyroJson<{ ask: string[] }>(['me']);
  const blocked = read<{ id: number; company: string; role: string; status: string; notes: string }>(
    `SELECT id, company_name AS company, role, status, notes FROM applications WHERE status IN ('NeedsInput','NeedsConsent','Failed') ORDER BY updated_at DESC LIMIT 50`);
  const logins = Object.values(await getLogins());
  const signIn = logins.filter((l) => l.state !== 'in').length;
  const nothing = !prompts.length && !questions.length && !me.ask.length && !blocked.length && !signIn;

  return (
    <>
      <PageTitle title="Needs you" sub="Everything waiting on you, most urgent first. Answers go into your profile, so nothing is asked twice." />
      <Flash q={q} />
      {nothing && <Empty>Nothing needs you right now.</Empty>}

      {prompts.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-medium text-primary">A run is waiting ({prompts.length})</h2>
          <div className="space-y-3">{prompts.map((p) => <PromptCard key={p.id} p={p} back={back} />)}</div>
        </section>
      )}

      {signIn > 0 && <section className="mb-8"><SignInChecklist logins={logins} back={back} only="missing" /></section>}

      {me.ask.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">Profile gaps ({me.ask.length})</h2>
          <p className="mb-3 text-xs text-muted-foreground">What application forms ask for that VEYRO doesn&apos;t know yet. A form that needs one of these is skipped until it&apos;s filled. Fill what you can; blanks stay as they are. Saved to profile/me.yml.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            {Object.entries(Object.groupBy(me.ask, fieldGroup)).map(([group, paths]) => (
              <Card key={group} data-testid={`gaps-${group}`}>
                <CardHeader><CardTitle className="text-foreground">{group} ({paths!.length})</CardTitle></CardHeader>
                <CardContent>
                  <form action={setProfileValues} className="space-y-2">
                    <Back to={back} />
                    {paths!.map((path) => {
                      const f = fieldLabel(path);
                      return (
                        <label key={path} className="grid grid-cols-[minmax(8rem,14rem)_1fr] items-center gap-2 text-sm">
                          <span>{f.label}</span>
                          <Input name={`v:${path}`} aria-label={path} placeholder={f.hint ?? ''} className="h-8" />
                        </label>
                      );
                    })}
                    <Button type="submit" size="sm">Save {group.toLowerCase()}</Button>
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
                    <div className="text-sm">“{x.question}” <span className="text-xs text-muted-foreground">{x.connector} · {ago(x.created_at)}</span></div>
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
        <section>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Applications that stopped ({blocked.length})</h2>
          <Card>
            <CardHeader><CardTitle>Finish these by hand, or answer the question above and re-run</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {blocked.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/applications/${a.id}`} className="hover:text-primary">{a.company} · <span className="text-muted-foreground">{a.role}</span></Link>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">{a.notes?.slice(0, 80)} <StatusBadge status={a.status} /></span>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      )}
    </>
  );
}
