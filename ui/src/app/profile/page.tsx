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
import { setProfileValues, writeProfileFile } from '../actions';
import { getProfileSchema, type ProfileSection } from '@/lib/connectors';

// the same folder the CLI writes to
const PROFILE = process.env.VEYRO_PROFILE || join(/* turbopackIgnore: true */ REPO_ROOT, 'profile');

export const metadata = { title: 'Profile' };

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
  answers: [{ file: 'answer-bank.md', note: 'How forms get answered. Rows you add from the Inbox land at the end.' }],
  templates: [
    { file: 'outreach/templates.md', note: 'Application, referral and follow-up emails, LinkedIn notes and DMs.' },
    { file: 'outreach/cold-email-template.md', note: 'Cold emails to founders and hiring owners.' },
  ],
  proof: [{ file: 'article-digest.md', note: 'Projects with their real status. Status labels here are binding in everything VEYRO writes.' }],
};

type Me = Record<string, unknown> & { computed: { experience: { text: string; decimal: number }; earliest_start: string }; ask: string[] };

const shown = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? Object.values(x as object).filter(Boolean).join(' · ') : String(x))).join(' | ') : v === null || v === undefined ? '' : String(v));

// One card per section of me.yml (labels, hints and progress from `veyro profile schema`),
// saved section by section. Lists are shown; they are edited in profile/me.yml.
function SectionCard({ s, back }: { s: ProfileSection; back: string }) {
  const done = s.total ? Math.round((s.filled / s.total) * 100) : 100;
  return (
    <Card data-testid={`section-${s.id}`}>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-foreground">
          <span>{s.title}</span>
          <span className="text-xs font-normal text-muted-foreground">{s.filled}/{s.total}{s.ask ? ` · ${s.ask} still needed` : ''}</span>
        </CardTitle>
        <div className="h-1 overflow-hidden rounded bg-muted"><div className="h-1 bg-primary" style={{ width: `${done}%` }} /></div>
        {s.about && <p className="text-xs text-muted-foreground">{s.about}</p>}
      </CardHeader>
      <CardContent>
        <form action={setProfileValues} className="space-y-2">
          <Back to={back} />
          {s.fields.map((f) => (
            <label key={f.path} className="grid grid-cols-[minmax(8rem,15rem)_1fr] items-center gap-2 text-sm">
              <span className={cn('break-words text-muted-foreground', f.state === 'ask' && 'text-primary')} title={f.path}>{f.label}{f.setup && <span className="text-primary"> *</span>}</span>
              {f.list
                ? <span className="text-xs [overflow-wrap:anywhere]">{shown(f.value) || <span className="text-muted-foreground">empty (edit in me.yml)</span>}</span>
                : <><input type="hidden" name={`o:${f.path}`} value={shown(f.value)} /><Input name={`v:${f.path}`} aria-label={f.path} defaultValue={shown(f.value)} placeholder={f.hint ?? (f.state === 'ask' ? 'still needed' : '')} className={cn('h-8', f.state === 'ask' && 'border-primary/60')} /></>}
            </label>
          ))}
          <Button type="submit" size="sm" variant="outline">Save {s.title.toLowerCase()}</Button>
        </form>
      </CardContent>
    </Card>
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
  const [me, schema] = tab === 'facts' ? await Promise.all([veyroJson<Me>(['me']), getProfileSchema()]) : [null, null];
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
            <Card><CardHeader><CardTitle>Still unknown</CardTitle></CardHeader><CardContent className="text-lg font-semibold">{me.ask.length ? <Link href="/inbox" className="text-primary">{me.ask.length} field{me.ask.length === 1 ? '' : 's'} →</Link> : 'none'}</CardContent></Card>
          </div>
          {schema && schema.setup.length > 0 && (
            <p className="mb-4 rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm">
              {schema.setup.length} essentials (marked *) are still empty. Fill them below, or run <code>node bin/veyro.mjs profile init</code> in a terminal to be asked one by one.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {schema?.sections.map((s) => <SectionCard key={s.id} s={s} back={back} />)}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Saving a section writes only the fields you changed or filled; an emptied field keeps its value. Lists (skills, cities, degrees) are edited in profile/me.yml directly.</p>
        </>
      )}

      {FILE_TABS[tab] && <div className="space-y-4">{FILE_TABS[tab].map((f) => <FileEditor key={f.file} {...f} back={back} />)}</div>}

      {tab === 'resumes' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Each variant is cv.md reordered for one target; keep one per role you aim for. Add a variant by adding a file to profile/resume/. Saving rebuilds its PDF and ATS score. Facts must come from cv.md. See the result on the <Link href="/resumes" className="text-primary">Resumes</Link> page.</p>
          {variants.map((f) => <FileEditor key={f} file={`resume/${f}`} note="Front matter: slug, label, title, default, and what the matcher reads: keywords, roles, skills, industries." back={back} rebuild />)}
        </div>
      )}
    </>
  );
}
