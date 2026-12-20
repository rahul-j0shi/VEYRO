// Profile and setup: init, status, me, profile, unset.
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { PROFILE_DIR, REPO_ROOT } from '../../config/paths.mjs';
import { describeProfile, fieldInfo } from '../../domain/profile/schema.mjs';
import { existsSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { setMeValue } from '../../domain/profile/write.mjs';
import { loadMe, experience, unknowns, profilePath } from '../../domain/profile/index.mjs';
import { buildVariant } from '../../domain/resumes/build.mjs';
import { print, withDb } from '../helpers.mjs';

async function profileInit() {
  if (!existsSync(PROFILE_DIR)) {
    cpSync(join(REPO_ROOT, 'profile.example'), PROFILE_DIR, { recursive: true });
    console.log(`Created ${PROFILE_DIR} from profile.example/ (it stays on this machine: profile/ is gitignored).`);
  }
  const { setup } = describeProfile(loadMe());
  if (!setup.length) return console.log('The essentials are filled in. The rest: the Profile page in the UI, or profile/me.yml.');
  if (!process.stdin.isTTY) {
    console.log('Still needed (run this in a terminal to answer them one by one):');
    for (const p of setup) console.log(`  ${p.padEnd(34)} ${fieldInfo(p).label}`);
    return;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log(`${setup.length} essentials. Enter to skip one; you can fill it later on the Profile page.\n`);
  try {
    for (const path of setup) {
      const f = fieldInfo(path);
      const answer = (await rl.question(`${f.label}${f.hint ? ` (${f.hint})` : ''}: `)).trim();
      if (answer) setMeValue(path, answer);
    }
  } finally {
    rl.close();
  }
  const left = describeProfile(loadMe());
  console.log(`\nSaved. ${left.ask.length} fields are still ASK; forms that need them are skipped until you fill them.`);
}

export default (argv) => ({
  init() {
    withDb(() => console.log('veyro.db ready'));
  },


  status() {
    withDb((db) => {
      for (const t of ['companies', 'people', 'listings', 'screenings', 'applications', 'outreach', 'documents', 'resume_variants', 'open_questions', 'runs']) {
        console.log(`${t.padEnd(16)} ${db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n}`);
      }
      const q = db.prepare(`SELECT COUNT(*) AS n FROM listings l WHERE status = 'fit' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id AND a.status NOT IN ('Evaluated','NeedsInput','NeedsConsent','Failed'))`).get().n;
      console.log(`\nfit, not applied ${q}`);
    });
    const me = loadMe();
    const x = experience(me);
    console.log(`profile          ${me.identity.full_name}, ${x.text} full-time (${x.decimal})`);
    const ask = unknowns(me);
    if (ask.length) console.log(`still ASK        ${ask.join(', ')}`);
  },


  // Everything a form needs, with today's computed values. Flows read this once per run.
  me() {
    const me = loadMe();
    const x = experience(me);
    const days = Number(me.notice?.contractual_days);
    const start = new Date(Date.now() + (Number.isFinite(days) ? days : 0) * 86_400_000);
    print({ ...me, computed: { experience: x, earliest_start: start.toISOString().slice(0, 10), today: new Date().toISOString().slice(0, 10) }, ask: unknowns(me) });
  },


  // veyro profile set <dotted.path> "<value>"     one value in profile/me.yml
  // veyro profile write <file> < content          replace an editable profile file (resume variants rebuild)
  profile() {
    const [action, path, ...rest] = argv;
    if (action === 'set' && path) return print(setMeValue(path, rest.join(' ')));
    if (action === 'write' && path) {
      const rel = path.replace(/^profile\//, '');
      const editable = /^(cv\.md|article-digest\.md|answer-bank\.md|outreach\/[a-z0-9-]+\.md|resume\/[a-z0-9-]+\.md)$/;
      if (!editable.test(rel)) throw new Error(`${rel} is not editable from here`);
      const content = readFileSync(0, 'utf8');
      if (!content.trim()) throw new Error('refusing to write an empty file');
      writeFileSync(profilePath(rel), content.endsWith('\n') ? content : `${content}\n`);
      if (rel.startsWith('resume/')) {
        const r = withDb((db) => buildVariant(db, profilePath(rel)));
        return print({ written: rel, built: r });
      }
      return print({ written: rel });
    }
    // the profile, section by section, with labels, hints and progress (the UI's Profile page reads this)
    if (action === 'schema') return print(describeProfile(loadMe()));
    // first-time setup: copy profile.example/ if there is no profile yet, then ask the essentials
    if (action === 'init') return profileInit();
    throw new Error('usage: veyro profile init | schema | set <dotted.path> "<value>" | write <file> < content');
  },


  // veyro unset <key>   remove a setting (back to the default)
  unset() {
    withDb((db) => db.prepare('DELETE FROM settings WHERE key = ?').run(argv[0]));
    console.log(`${argv[0]} reset to default`);
  },
});
