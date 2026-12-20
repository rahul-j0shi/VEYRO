// Pre-flight: everything a UI-started run needs, each with a fix when it fails.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { now } from '../../db/index.mjs';
import { getSetting, setSetting } from '../../domain/applications/gates.mjs';
import { loadMe, unknowns } from '../../domain/profile/index.mjs';
import { PROFILE_DIR } from '../../config/paths.mjs';

const CHROME_TTL_MS = 10 * 60 * 1000;

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout ?? 10_000, input: '', ...opts });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

export function claudeInstalled() {
  const r = sh('claude', ['--version']);
  return r.ok ? { ok: true, detail: r.out } : { ok: false, detail: 'claude not found on PATH' };
}

// How Claude Code is signed in, from `claude auth status` (JSON; exit 0 when signed in).
// authMethod: none | claude.ai | oauth_token | api_key | api_key_helper | third_party.
// VEYRO reads only this summary, never a token. Claude in Chrome works only with claude.ai.
export function claudeAuth() {
  const r = sh('claude', ['auth', 'status'], { timeout: 15_000 });
  try {
    const j = JSON.parse(r.out);
    return { ok: j.authMethod && j.authMethod !== 'none', method: j.authMethod ?? 'none', expires: j.loginExpiresAt ?? null };
  } catch {
    return { ok: false, method: 'unknown', expires: null, detail: (r.err || r.out || 'claude auth status gave no answer').split('\n')[0].slice(0, 200) };
  }
}

export const AUTH_LABEL = {
  'claude.ai': 'a Claude account',
  oauth_token: 'a long-lived token (claude setup-token)',
  api_key: 'an Anthropic API key',
  api_key_helper: 'an API key helper',
  third_party: 'a cloud provider (Bedrock, Vertex, Foundry)',
  none: 'not signed in',
};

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
  // Listing tabs is allowed even where acting is not, so ask to open (and close) a tab: that is what every run needs.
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
      // Connected, but Chrome wants an approval a background session can't give: runs open a Claude Code window for it.
      ? { ok: true, detail: 'connected; the first Chrome step of each run asks for your yes in the Inbox' }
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
      'Answer them in the Inbox or on the Profile page; forms that need them are skipped until then', 'warn');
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
  add('claude', 'Claude Code', cl.ok, cl.detail, 'Install Claude Code: see https://code.claude.com/docs/en/setup');
  if (cl.ok) {
    const au = claudeAuth();
    const label = AUTH_LABEL[au.method] ?? au.detail ?? au.method;
    add('auth', 'Claude Code sign-in', au.ok, au.ok ? `signed in with ${label}${au.expires ? `, until ${String(au.expires).slice(0, 10)}` : ''}` : label,
      'Sign in to Claude Code yourself: run `claude auth login` in a terminal, or set ANTHROPIC_API_KEY. VEYRO never handles this sign-in.');
    if (au.ok) {
      add('chrome-auth', 'Sign-in works with Claude in Chrome', au.method === 'claude.ai', au.method === 'claude.ai' ? 'yes' : `no: Claude in Chrome needs a Claude account sign-in, not ${label}`,
        'Board flows run in Claude in Chrome, which needs Claude Code signed in with a Claude account (claude auth login). With an API key, the code flows still run: find from company sites and feeds, research, company-site applications in Playwright, and email.', 'warn');
    }
  }

  const cr = chromeRunning();
  add('chrome', 'Chrome is open', cr.ok, cr.detail, 'Open Google Chrome, signed in to your job boards');

  if (chrome && cl.ok) {
    const ext = chromeExtension(db, { force: forceChrome });
    add('extension', 'Claude in Chrome extension', ext.ok, `${ext.detail}${ext.cached ? ' (checked recently)' : ''}`,
      'Install the Claude in Chrome extension, sign it in to the same Claude account as Claude Code, run `claude --chrome` once in a terminal, then check again. See https://code.claude.com/docs/en/chrome');
  }

  return { ok: checks.every((c) => c.level !== 'error'), checks, profileDir: PROFILE_DIR };
}
