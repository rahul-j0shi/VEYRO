// Resume variants: build, list, export, pick, board sync.
import { readFileSync } from 'node:fs';
import { loadConnectors } from '../../connectors/registry.mjs';
import { buildVariant, variantFiles, exportVariant, markSynced, staleBoards } from '../../domain/resumes/build.mjs';
import { pickVariant } from '../../domain/resumes/pick.mjs';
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
      print(withDb((db) => db.prepare(`SELECT slug, label, ats_score, is_default, length(content_pdf) AS pdf_bytes, updated_at FROM resume_variants`).all()));
    } else if (action === 'export') {
      console.log(withDb((db) => exportVariant(db, rest[0] ?? db.prepare('SELECT slug FROM resume_variants WHERE is_default = 1').get()?.slug)));
    } else if (action === 'pick') {
      print(withDb((db) => {
        let jd = f['jd-file'] ? readFileSync(f['jd-file'], 'utf8') : null;
        if (!jd) {
          const l = f.listing ? db.prepare('SELECT title, jd_text FROM listings WHERE id = ?').get(Number(f.listing))
            : db.prepare('SELECT title, jd_text FROM listings WHERE url = ?').get(f.url);
          if (!l) throw new Error('listing not found');
          jd = `${l.title ?? ''}\n${l.jd_text ?? ''}`;
        }
        const variants = db.prepare('SELECT slug, keywords, is_default FROM resume_variants').all().map((v) => ({ ...v, keywords: JSON.parse(v.keywords ?? '[]') }));
        return pickVariant(jd, variants);
      }));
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
