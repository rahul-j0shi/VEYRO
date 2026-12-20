// Resume variants: build, list, export, pick, board sync.
import { readFileSync } from 'node:fs';
import { loadConnectors } from '../../connectors/registry.mjs';
import { buildVariant, variantFiles, exportVariant, markSynced, staleBoards } from '../../domain/resumes/build.mjs';
import { matchResumeWithTiebreak, storedVariants } from '../../domain/resumes/match.mjs';
import { loadConfig } from '../../config/index.mjs';
import { askLean } from '../../libs/platform-llm/index.mjs';
import { flags, print, withDb } from '../helpers.mjs';

export default (argv) => ({
  // veyro resume build | list | export <slug> | pick (--url U | --listing ID | --jd-file F) | synced <board> <slug> | boards
  async resume() {
    const [action, ...rest] = argv;
    const f = flags(rest);
    if (action === 'build') {
      const files = variantFiles();
      if (!files.length) throw new Error('no variants in profile/resume/*.md');
      withDb((db) => files.forEach((file) => print(buildVariant(db, file))));
    } else if (action === 'list') {
      print(withDb((db) => db.prepare(`SELECT slug, label, ats_score, is_default, length(content_pdf) AS pdf_bytes, json_extract(match_json, '$.roles') AS roles, updated_at FROM resume_variants`).all()));
    } else if (action === 'export') {
      console.log(withDb((db) => exportVariant(db, rest[0] ?? db.prepare('SELECT slug FROM resume_variants WHERE is_default = 1').get()?.slug)));
    } else if (action === 'pick') {
      // veyro resume pick --url U | --listing ID | --jd-file F [--title T] [--ai | --no-ai]
      const { job, variants } = withDb((db) => {
        let j;
        if (f['jd-file']) j = { title: f.title ?? '', jd: readFileSync(f['jd-file'], 'utf8') };
        else {
          const l = f.listing ? db.prepare('SELECT title, jd_text, company_id FROM listings WHERE id = ?').get(Number(f.listing))
            : db.prepare('SELECT title, jd_text, company_id FROM listings WHERE url = ?').get(f.url);
          if (!l) throw new Error('listing not found');
          const company = l.company_id ? db.prepare('SELECT industries, tags, one_liner, description FROM companies WHERE id = ?').get(l.company_id) : null;
          j = { title: l.title ?? '', jd: l.jd_text ?? '', company };
        }
        return { job: j, variants: storedVariants(db) };
      });
      const cfg = loadConfig().resumes;
      const tiebreak = f['no-ai'] ? false : Boolean(f.ai) || cfg['ai-tiebreak'];
      print(await matchResumeWithTiebreak(job, variants, { tiebreak, margin: cfg['tiebreak-margin'], ask: (p) => askLean(p, { model: 'haiku' }) }));
    } else if (action === 'synced') {
      withDb((db) => markSynced(db, rest[0], rest[1], f.file ?? null));
      console.log(`${rest[0]} now holds ${rest[1]}`);
    } else if (action === 'boards') {
      const boards = [...(await loadConnectors()).values()].filter((c) => c.resumeMode === 'profile').map((c) => c.id);
      print(withDb((db) => staleBoards(db, boards)));
    } else {
      throw new Error('usage: veyro resume build | list | export [slug] | pick --url U | synced <board> <slug> | boards');
    }
  },
});
