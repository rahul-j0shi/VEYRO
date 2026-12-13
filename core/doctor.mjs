// Pre-flight: everything a UI-started run needs, each with a fix when it fails.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { now } from './db.mjs';
import { getSetting, setSetting } from './gates.mjs';
import { loadMe, unknowns } from './profile.mjs';
import { PROFILE_DIR } from './paths.mjs';

const CHROME_TTL_MS = 10 * 60 * 1000;

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout ?? 10_000, input: '', ...opts });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

export function claudeInstalled() {
  const r = sh('claude', ['--version']);
  return r.ok ? { ok: true, detail: r.out } : { ok: false, detail: 'claude not found on PATH' };
}

export function chromeRunning() {
  const r = sh('ps', ['-eo', 'comm=']);
  const procs = r.out.split('\n').map((s) => s.trim().toLowerCase());
  const hit = procs.find((p) => /^(chrome|google-chrome|chromium|chromium-browser)$/.test(p));
  return hit ? { ok: true, detail: hit } : { ok: false, detail: 'no Chrome process found' };
}

/**
 * Ask a tiny Haiku session to list Chrome tabs through the extension (~$0.03).
 * Cached for 10 minutes in settings unless force is set.
 */
export function chromeExtension(db, { force = false } = {}) {
  const cached = getSetting(db, 'doctor:chrome');
  if (cached && !force) {
    const c = JSON.parse(cached);
    if (Date.now() - Date.parse(c.at) < CHROME_TTL_MS) return { ...c, cached: true };
  }
  // Listing tabs is allowed even where acting is not, so open (and close) a tab: that is what every run needs.
  const prompt = 'Call the Claude in Chrome tool tabs_context_mcp once with createIfEmpty true, then close the tab it created with tabs_close_mcp. Then reply with exactly one line: CHROME_OK if both worked, or CHROME_FAIL <short error> if no Chrome tool exists or a call failed.';
  const r = sh('claude', ['-p', '--chrome', '--model', 'haiku', '--setting-sources', '',
    '--allowedTools', 'mcp__claude-in-chrome', '--output-format', 'json', prompt], { cwd: tmpdir(), timeout: 150_000 });
  let result;
  try {
    const j = JSON.parse(r.out);
    const line = String(j.result ?? '').trim();
    const denied = (j.permission_denials ?? []).filter((d) => String(d.tool_name).startsWith('mcp__claude-in-chrome'));
    // Trust what happened, not what the model says: a denied tool call is a failure even if it replied OK.
    result = denied.length
      ? { ok: false, detail: `connected, but background sessions are refused the Chrome tools (permission denied for ${denied[0].tool_name.replace('mcp__claude-in-chrome__', '')})` }
      : line.startsWith('CHROME_OK')
      ? { ok: true, detail: 'connected, and a background session can open a tab' }
      : { ok: false, detail: line.replace('CHROME_FAIL', '').trim() || 'no answer from the extension' };
  } catch {
    result = { ok: false, detail: (r.err || r.out || 'claude did not answer').split('\n')[0].slice(0, 200) };
  }
  const saved = { ...result, at: now() };
  setSetting(db, 'doctor:chrome', JSON.stringify(saved));
  return saved;
}

function playwrightChromium() {
  const dir = join(homedir(), '.cache', 'ms-playwright');
  return existsSync(dir) && readdirSync(dir).some((d) => d.startsWith('chromium'));
}

/** All checks. Pass { chrome: true } to include the extension probe (uses the 10-min cache). */
export function doctor(db, { chrome = false, forceChrome = false } = {}) {
  const checks = [];
  const add = (id, label, ok, detail, fix = null, level = 'error') => checks.push({ id, label, ok, detail, fix: ok ? null : fix, level: ok ? 'ok' : level });

  const [major, minor] = process.versions.node.split('.').map(Number);
  add('node', 'Node 22.13+', major > 22 || (major === 22 && minor >= 13), `v${process.versions.node}`, 'Install Node 22.13 or newer');

  let me = null;
  try {
    me = loadMe();
    add('profile', 'Profile (profile/me.yml)', true, me.identity?.full_name ?? 'loaded');
  } catch (e) {
    add('profile', 'Profile (profile/me.yml)', false, e.message, 'cp -r profile.example profile, then fill in profile/me.yml');
  }
  if (me) {
    const ask = unknowns(me);
    add('ask', 'Profile gaps', ask.length === 0, ask.length ? `${ask.length} still ASK: ${ask.join(', ')}` : 'none',
      'Answer them on the Needs you page; forms that need them are skipped until then', 'warn');
  }

  const variants = db.prepare('SELECT COUNT(*) AS n FROM resume_variants WHERE content_pdf IS NOT NULL').get().n;
  add('resumes', 'Resume variants built', variants > 0, `${variants} built`, 'node bin/veyro.mjs resume build');

  const kill = getSetting(db, 'kill');
  add('kill', 'Kill switch', !kill, kill ? `on: ${kill}` : 'off', 'Press Resume on the Dashboard', 'warn');

  add('gmail', 'Gmail for emails', Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD),
    process.env.GMAIL_USER || 'not set', 'Put GMAIL_USER and GMAIL_APP_PASSWORD in .env (see .env.example)', 'warn');

  add('playwright', 'Playwright Chromium (PDFs, company ATS forms)', playwrightChromium(), playwrightChromium() ? 'installed' : 'missing',
    'npx playwright install chromium');

  const cl = claudeInstalled();
  add('claude', 'Claude Code', cl.ok, cl.detail, 'Install Claude Code and sign in: npm i -g @anthropic-ai/claude-code, then run claude once');

  const cr = chromeRunning();
  add('chrome', 'Chrome is open', cr.ok, cr.detail, 'Open Google Chrome, signed in to your job boards');

  if (chrome && cl.ok) {
    const ext = chromeExtension(db, { force: forceChrome });
    add('extension', 'Claude in Chrome extension', ext.ok, `${ext.detail}${ext.cached ? ' (checked recently)' : ''}`,
      /refused the Chrome tools/.test(ext.detail)
        ? 'Background runs cannot drive Chrome on this setup: run Scan & Apply from an interactive Claude Code session (claude --chrome, then /veyro-apply)'
        : 'In Chrome, open the Claude extension and connect it to Claude Code (claude --chrome once in a terminal), then Retry');
  }

  return { ok: checks.every((c) => c.level !== 'error'), checks, profileDir: PROFILE_DIR };
}
