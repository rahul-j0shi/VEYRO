import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import { Back, backTo, Flash } from '@/components/flash';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { veyroJson } from '@/lib/cli';
import { REPO_ROOT } from '@/lib/db';
import { cn } from '@/lib/utils';
import { setProfileValue, writeProfileFile } from '../actions';

const PROFILE = join(/* turbopackIgnore: true */ REPO_ROOT, 'profile');

const TABS: [string, string][] = [
  ['facts', 'Facts'],
  ['cv', 'CV'],
  ['answers', 'Answer bank'],
  ['templates', 'Outreach templates'],
  ['resumes', 'Resume variants'],
  ['proof', 'Proof points'],
];

const FILE_TABS: Record<string, { file: string; note: string }[]> = {
  cv: [{ file: 'cv.md', note: 'The master CV: every fact a resume, form or email may use. Add facts here first.' }],
  answers: [{ file: 'answer-bank.md', note: 'How forms get answered. Rows you add on the Needs you page land at the end.' }],
  templates: [
    { file: 'outreach/templates.md', note: 'Application, referral and follow-up emails, LinkedIn notes and DMs.' },
    { file: 'outreach/cold-email-template.md', note: 'Cold emails to founders and hiring owners.' },
  ],
  proof: [{ file: 'article-digest.md', note: 'Projects with their real status. Status labels here are binding in everything VEYRO writes.' }],
};

type Me = Record<string, unknown> & { computed: { experience: { text: string; decimal: number }; earliest_start: string }; ask: string[] };

function Leafs({ obj, prefix, back }: { obj: Record<string, unknown>; prefix: string; back: string }) {
  return (
    <div className="space-y-2">
      {Object.entries(obj).map(([k, v]) => {
        const path = `${prefix}.${k}`;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          return (
            <div key={path} className="rounded-md border p-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">{k}</div>
              <Leafs obj={v as Record<string, unknown>} prefix={path} back={back} />
            </div>
          );
        }
        if (Array.isArray(v)) {
          return (
            <div key={path} className="grid grid-cols-[minmax(7rem,13rem)_1fr] gap-2 text-sm">
              <span className="break-words text-muted-foreground">{k.replace(/_/g, ' ')}</span>
              <span>{v.map((x) => (typeof x === 'object' ? Object.values(x as object).filter(Boolean).join(' · ') : String(x))).join(' | ')}</span>
            </div>
          );
        }
        const ask = v === 'ASK';
        return (
          <form key={path} action={setProfileValue} className="grid grid-cols-[minmax(7rem,13rem)_1fr_auto] items-center gap-2 text-sm">
            <Back to={back} />
            <input type="hidden" name="path" value={path} />
            <label htmlFor={path} className={cn('break-words text-muted-foreground', ask && 'text-primary')}>{k.replace(/_/g, ' ')}</label>
            <Input id={path} name="value" defaultValue={ask ? '' : String(v ?? '')} placeholder={ask ? 'not set yet (ASK)' : ''} className={cn('h-8', ask && 'border-primary/60')} />
            <Button type="submit" size="sm" variant="outline">Save</Button>
          </form>
        );
      })}
    </div>
  );
}

function FileEditor({ file, note, back, rebuild = false }: { file: string; note: string; back: string; rebuild?: boolean }) {
  const path = join(PROFILE, file);
  const content = existsSync(path) ? readFileSync(path, 'utf8') : '';
  return (
    <Card>
      <CardHeader><CardTitle className="font-mono text-foreground">profile/{file}</CardTitle><p className="text-xs text-muted-foreground">{note}</p></CardHeader>
      <CardContent>
        <form action={writeProfileFile} className="space-y-2">
          <Back to={back} />
          <input type="hidden" name="file" value={file} />
          <Textarea name="content" aria-label={file} defaultValue={content} rows={24} />
          <Button type="submit" size="sm">{rebuild ? 'Save and rebuild PDF' : 'Save'}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default async function Profile({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const tab = TABS.some(([t]) => t === q.tab) ? q.tab! : 'facts';
  const back = backTo('/profile', { tab });
  const me = tab === 'facts' ? await veyroJson<Me>(['me']) : null;
  const variants = tab === 'resumes' && existsSync(join(PROFILE, 'resume')) ? readdirSync(join(PROFILE, 'resume')).filter((f) => f.endsWith('.md')).sort() : [];

  return (
    <>
      <PageTitle title="Profile" sub="Everything VEYRO knows about you. It lives in profile/ on this machine only and never goes to GitHub." />
      <Flash q={q} />
      <nav className="mb-5 flex flex-wrap gap-1 border-b">
        {TABS.map(([t, label]) => (
          <Link key={t} href={`/profile?tab=${t}`} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', t === tab ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>{label}</Link>
        ))}
      </nav>

      {me && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Card><CardHeader><CardTitle>Experience (computed today)</CardTitle></CardHeader><CardContent className="text-lg font-semibold">{me.computed.experience.text}</CardContent></Card>
            <Card><CardHeader><CardTitle>Earliest start (notice)</CardTitle></CardHeader><CardContent className="text-lg font-semibold">{me.computed.earliest_start}</CardContent></Card>
            <Card><CardHeader><CardTitle>Still unknown</CardTitle></CardHeader><CardContent className="text-lg font-semibold">{me.ask.length ? <Link href="/needs-you" className="text-primary">{me.ask.length} fields →</Link> : 'none'}</CardContent></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {Object.entries(me).filter(([k]) => !['computed', 'ask'].includes(k)).map(([section, v]) => (
              <Card key={section}>
                <CardHeader><CardTitle className="text-foreground">{section.replace(/_/g, ' ')}</CardTitle></CardHeader>
                <CardContent>
                  {v && typeof v === 'object' && !Array.isArray(v) ? <Leafs obj={v as Record<string, unknown>} prefix={section} back={back} /> : <span className="text-sm">{String(v)}</span>}
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Lists (skills, cities, degrees) are edited in profile/me.yml directly.</p>
        </>
      )}

      {FILE_TABS[tab] && <div className="space-y-4">{FILE_TABS[tab].map((f) => <FileEditor key={f.file} {...f} back={back} />)}</div>}

      {tab === 'resumes' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Each variant is cv.md reordered for one target. Saving rebuilds its PDF and ATS score. Facts must come from cv.md. See the result on the <Link href="/resumes" className="text-primary">Resumes</Link> page.</p>
          {variants.map((f) => <FileEditor key={f} file={`resume/${f}`} note="Front matter: slug, label, title, default, keywords (what the picker matches in a JD)." back={back} rebuild />)}
        </div>
      )}
    </>
  );
}
