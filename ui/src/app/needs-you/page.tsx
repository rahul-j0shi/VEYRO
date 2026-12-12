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
import { answerQuestion, setProfileValue } from '../actions';

// What each ASK field means, in plain words.
const HINT: Record<string, string> = {
  'identity.date_of_birth': 'Date of birth (YYYY-MM-DD)',
  'location.postal_code': 'PIN code',
  'location.address_line_1': 'Street address (line 1)',
  'skills.years_per_skill': 'Years per skill, e.g. "Python 2, SQL 2, AWS 2, Kafka 1, Go 1"',
  'compensation.current_ctc_lpa': 'Current CTC in LPA',
  'compensation.expected_text': 'Expected CTC, as you want it written',
};

export default async function NeedsYou({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/needs-you', q);
  const prompts = read<Prompt>(`SELECT * FROM prompts WHERE status = 'waiting' ORDER BY created_at`);
  const questions = read<{ id: number; question: string; connector: string; created_at: string; url: string }>(
    `SELECT q.id, q.question, q.connector, q.created_at, l.url FROM open_questions q LEFT JOIN listings l ON l.id = q.listing_id WHERE q.answer IS NULL ORDER BY q.created_at DESC`);
  const me = await veyroJson<{ ask: string[] }>(['me']);
  const blocked = read<{ id: number; company: string; role: string; status: string; notes: string }>(
    `SELECT id, company_name AS company, role, status, notes FROM applications WHERE status IN ('NeedsInput','NeedsConsent','Failed') ORDER BY updated_at DESC LIMIT 50`);
  const nothing = !prompts.length && !questions.length && !me.ask.length && !blocked.length;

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

      {me.ask.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">Profile gaps ({me.ask.length})</h2>
          <p className="mb-3 text-xs text-muted-foreground">Forms that ask for these are skipped until you fill them. Saved to profile/me.yml.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {me.ask.map((path) => (
              <Card key={path}>
                <CardContent className="pt-4">
                  <form action={setProfileValue} className="space-y-2">
                    <Back to={back} />
                    <input type="hidden" name="path" value={path} />
                    <label className="block text-sm">{HINT[path] ?? path} <span className="text-xs text-muted-foreground">({path})</span></label>
                    <div className="flex gap-2">
                      <Input name="value" aria-label={path} required className="flex-1" />
                      <Button type="submit" size="sm">Save</Button>
                    </div>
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
