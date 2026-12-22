#!/usr/bin/env node

/**
 * check-liveness.mjs — Playwright job link liveness checker
 *
 * Tests whether job posting URLs are still active or have expired.
 * Uses the same detection logic as scan.md step 7.5.
 * Zero Claude API tokens. Two rungs: a free public-API check first
 * (liveness-api.mjs, no browser), then Playwright for everything else.
 *
 * An `expired` verdict is recorded back into data/scan-history.tsv as a
 * `skipped_expired` row, so a posting confirmed dead once stops resurfacing.
 * See recordExpiredVerdicts below for why that is default-on.
 *
 * Usage:
 *   node check-liveness.mjs <url1> [url2] ...
 *   node check-liveness.mjs --file urls.txt
 *
 * Exit code: 0 if all active, 1 if any expired or uncertain
 */

import { readFile } from 'fs/promises';
import {
  checkUrlLivenessWithFallback,
  createHeadedPageProvider,
  newLivenessPage,
  createHostSpacer,
  takeSuppressedBlockCount,
  sleep,
} from './liveness-browser.mjs';
import { checkLivenessViaApi } from './liveness-api.mjs';
import { robotsAllows } from './robots-check.mjs';
import { planExpiredHistoryRows } from './liveness-core.mjs';
import { appendToScanHistory, seenJobKey, atomicWriteFile, DATA_ROOT, SCAN_HISTORY_PATH } from './scan.mjs';
import { mergeLivenessLog, parseLivenessLog } from './lib/posting-facts.mjs';
import { withPipelineLock } from './pipeline-lock.mjs';
import { isMainModule } from './lib/is-main-module.mjs';
import { localToday } from './lib/local-today.mjs';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { flagValue, hasFlag, validateFlags } from './lib/cli-flags.mjs';
import { browserLaunchOptions } from './lib/browser-launch.mjs';
import { playwrightInstallHint } from './lib/playwright-install-hint.mjs';

const USAGE = `Usage:
  node check-liveness.mjs [--no-fallback] [--throttle[=ms]] [--no-record] <url1> [url2] ...
  node check-liveness.mjs [--no-fallback] [--throttle[=ms]] [--no-record] --file urls.txt
  node check-liveness.mjs --no-record             # check only; write nothing to scan-history
  node check-liveness.mjs --help                  # print this usage block and exit
  node check-liveness.mjs -h                      # alias for --help`;

const KNOWN_FLAGS = [
  '--no-fallback', '--throttle', '--no-record', '--file', '--help', '-h',
];

/**
 * `--throttle` alone means the 5000ms default. `--throttle 1000` and
 * `--throttle=1000` both mean 1000. A non-numeric equals value stays on the
 * default rather than becoming a URL to check.
 *
 * @param {string[]} args
 * @returns {number}
 */
function throttleBaseMsFrom(args) {
  if (!hasFlag(args, '--throttle')) return 0;
  const eq = args.find((a) => typeof a === 'string' && a.startsWith('--throttle='));
  const raw = eq !== undefined ? eq.slice('--throttle='.length) : (() => {
    const idx = args.indexOf('--throttle');
    const next = idx === -1 ? undefined : args[idx + 1];
    return typeof next === 'string' && /^\d+$/.test(next) ? next : undefined;
  })();
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 5000;
}

/**
 * Tokens that are not flags and not a flag's operand. Those are the URLs.
 * `--dry-run` is not a flag this script accepts, so it never reaches here:
 * validateFlags rejects it first. A numeric `--throttle` operand is not a URL.
 *
 * @param {string[]} args
 * @returns {string[]}
 */
function urlPositionals(args) {
  const skip = new Set();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (typeof a !== 'string') continue;
    if (a.startsWith('--file=') || a.startsWith('--throttle=')) {
      skip.add(i);
      continue;
    }
    if (a === '--file') {
      skip.add(i);
      if (args[i + 1] !== undefined) skip.add(i + 1);
      continue;
    }
    if (a === '--throttle') {
      skip.add(i);
      const next = args[i + 1];
      if (typeof next === 'string' && /^\d+$/.test(next)) skip.add(i + 1);
      continue;
    }
    if (a === '-h' || a.startsWith('--')) skip.add(i);
  }
  return args.filter((_, i) => !skip.has(i));
}

/**
 * Is this run allowed to record its verdicts?
 *
 * Default-ON, opt-OUT. An opt-IN flag would be the bug wearing a fix: the
 * scheduled routines pass no flags, so a gated recording never runs from the
 * one caller that produces most of these verdicts — which is precisely how the
 * expensive `expired` result came to be computed and discarded.
 * `--no-record` covers the real need for the opposite: a read-only spot check
 * that leaves no trace.
 *
 * @param {string[]} args - process.argv.slice(2).
 * @returns {boolean}
 */
export function recordingEnabled(args = []) {
  return !args.includes('--no-record');
}

/**
 * Write the run's `expired` verdicts into data/scan-history.tsv.
 *
 * Everything about WHICH rows get written is decided by planExpiredHistoryRows
 * (only expired, only URLs the history knows, once each); this is the effect.
 * A history file that does not exist yet means no URL is known, so there is
 * nothing to retire and nothing to create.
 *
 * The row is stamped with localToday(), like every other scan-history writer:
 * a UTC day is the wrong day for most of the world for part of every day.
 *
 * The read and the append share ONE critical section. What to append is decided
 * by what the file already says, so reading outside the lock is a check-then-act:
 * a scanner appending the same `skipped_expired` row in between would leave two
 * death certificates for one posting. The lock is not reentrant, hence
 * `alreadyLocked` on the append rather than a second acquisition.
 *
 * @param {{url: string, result: string}[]} verdicts
 * @returns {Promise<number>} How many rows were written.
 */
export async function recordExpiredVerdicts(verdicts) {
  // This one check is deliberately OUTSIDE the lock, unlike the read below.
  // No history means no URL is known, so there is nothing to retire and no
  // reason to pay for a lock — and locking it would buy nothing, because the
  // scenario it looks like it prevents is not preventable. A scanner that
  // creates the file and surfaces this URL a microsecond after the check is
  // indistinguishable from one that does it a second after the whole function
  // returns: either way the posting was discovered after the verdict, and the
  // next sweep is what covers it. (The file is created by atomicWriteFile,
  // which renames into place, so this can never see a half-written history.)
  if (!existsSync(SCAN_HISTORY_PATH)) return 0;
  return withPipelineLock(SCAN_HISTORY_PATH, async () => {
    const rows = planExpiredHistoryRows(
      readFileSync(SCAN_HISTORY_PATH, 'utf-8'),
      verdicts,
      seenJobKey,
    );
    // The writer drops an alias when another spelling of that posting already
    // has a pinning skipped_expired row. The number below is rows that landed.
    if (rows.length > 0) return await appendToScanHistory(rows, localToday(), 'skipped_expired', { alreadyLocked: true });
    return 0;
  });
}

/**
 * Local wall time with its UTC offset, YYYY-MM-DDTHH:MM:SS+HH:MM: when one
 * verdict was observed. The offset keeps the order right across a DST change
 * or a move to another time zone; the first ten characters stay the local day.
 */
export function localStamp(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const off = -now.getTimezoneOffset();
  const zone = `${off < 0 ? '-' : '+'}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
  return `${localToday(now)}T${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}${zone}`;
}

export const LIVENESS_LOG_PATH = process.env.VEYRO_LIVENESS_LOG || join(DATA_ROOT, 'data', 'liveness-checks.tsv');

/**
 * Record each conclusive verdict (open or closed) with the time it was
 * observed, so the Today page can show when a posting was last checked. Uncertain and unreadable
 * verdicts are skipped: they say nothing about the posting.
 *
 * @param {{url: string, result: string, code?: string, checkedAt?: string}[]} verdicts
 * @returns {Promise<number>} conclusive verdicts applied
 */
export async function recordLivenessChecks(verdicts) {
  mkdirSync(dirname(LIVENESS_LOG_PATH), { recursive: true });
  return withPipelineLock(LIVENESS_LOG_PATH, async () => {
    const before = existsSync(LIVENESS_LOG_PATH) ? readFileSync(LIVENESS_LOG_PATH, 'utf-8') : '';
    const day = localToday();
    const after = mergeLivenessLog(before, verdicts, day);
    const touched = [...parseLivenessLog(after).values()].filter((v) => v.day === day).length;
    if (after !== before) atomicWriteFile(LIVENESS_LOG_PATH, after);
    return touched;
  });
}

async function main() {
  const args = process.argv.slice(2);

  // Unknown flags used to survive into the URL list: `--dry-run --file urls.txt`
  // checked three strings and never opened the file, and `--help` ran before
  // that filter so `--help --bogus` exited 0. validateFlags rejects the unknown
  // flag first, then prints help. --throttle's operand is optional (bare
  // `--throttle` is the 5000ms default), so the missing-operand check stays
  // here rather than in requireOperand.
  validateFlags(args, KNOWN_FLAGS, USAGE, {
    valueFlags: ['--file', '--throttle'],
  });

  if (hasFlag(args, '--file')) {
    const filePath = flagValue(args, '--file');
    if (typeof filePath !== 'string' || !filePath.trim() || filePath.startsWith('--')) {
      console.error('Error: --file requires a value');
      process.exit(1);
    }
  }

  // Portals like pracuj.pl serve a Cloudflare anti-bot wall to headless Chromium.
  // On a challenge we retry once in a headed browser (which clears it); pass
  // --no-fallback to stay fully headless (e.g. on a machine with no display).
  const noFallback = args.includes('--no-fallback');
  // --throttle, --throttle <ms>, or --throttle=<ms>: wait base..2*base ms
  // (jittered) between browser checks of the same host (createHostSpacer in
  // liveness-browser.mjs) to stay under rate-based WAF limits. pracuj.pl's
  // Cloudflare flags the session after ~2 rapid hits, so a bulk run needs
  // spacing. Bare --throttle uses a 5000ms base. The space form used to be
  // ignored (the number was checked as a URL) and the base stayed 5000.
  const throttleBaseMs = throttleBaseMsFrom(args);
  const record = recordingEnabled(args);
  const positional = urlPositionals(args);

  if (positional.length === 0 && !hasFlag(args, '--file')) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  let urls;
  if (hasFlag(args, '--file')) {
    const text = await readFile(flagValue(args, '--file'), 'utf-8');
    urls = text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  } else {
    urls = positional;
  }

  const notes = [
    noFallback ? null : 'headed fallback on challenge',
    throttleBaseMs ? `throttle ~${throttleBaseMs / 1000}-${(throttleBaseMs * 2) / 1000}s` : null,
    record ? null : 'no-record',
  ].filter(Boolean);
  console.log(`Checking ${urls.length} URL(s)...${notes.length ? ` (${notes.join(', ')})` : ''}\n`);

  // Lazy browser: the API rung resolves ATS postings with no browser at all, so we
  // only launch Playwright if a URL actually needs the fallback.
  let browser = null, page = null, headed = null;
  async function ensureBrowser() {
    if (browser) return;
    const { chromium } = await import('./lib/hardened-chromium.mjs');
    const launched = await chromium.launch(browserLaunchOptions({ headless: true }));
    try {
      page = await newLivenessPage(launched);
      headed = noFallback ? null : createHeadedPageProvider(chromium);
    } catch (err) {
      // Never leave a launched process behind when setup fails half way.
      await launched.close().catch(() => {});
      throw err;
    }
    browser = launched;
  }

  let active = 0, expired = 0, uncertain = 0, viaApi = 0;
  const verdicts = [];
  // --throttle spaces repeat browser visits to the same host; the API rung is
  // cheap and not WAF-rate-limited, so it never waits.
  const spacer = createHostSpacer(throttleBaseMs);
  // An Ashby board answers for every posting under its org: fetch each board
  // once per run, not once per posting.
  const boardCache = new Map();

  // Sequential — project rule: never Playwright in parallel
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    let result, reason, code;

    // Rung 1: zero-token ATS API check. A conclusive active/expired wins; otherwise fall through.
    const api = await checkLivenessViaApi(url, { boardCache });
    if (api) {
      ({ result, reason, code } = api);
      viaApi++;
    } else {
      // Rung 2: Playwright — handles non-ATS pages and inconclusive API results.
      // A browser that will not launch (missing binaries after a Playwright
      // update, no display) must not end the batch: every URL after it would
      // lose its verdict, including API-checkable ATS URLs that never needed
      // the browser. Report the URLs that needed it as uncertain with the
      // install hint and keep going; the exit code still reflects that they
      // were not confirmed.
      try {
        await ensureBrowser();
        const wait = spacer.waitBefore(url);
        if (wait) await sleep(wait);
        const getHeadedPage = headed ? () => headed.get() : undefined;
        try {
          ({ result, reason, code } = await checkUrlLivenessWithFallback(page, url, { getHeadedPage, robotsGate: robotsAllows }));
        } finally {
          // A failed visit counts too: that is when a WAF is most likely involved.
          spacer.visited(url);
        }
      } catch (err) {
        result = 'uncertain';
        code = 'browser_unavailable';
        const fix = err?.code === 'ERR_MODULE_NOT_FOUND' ? 'run `npm install`' : playwrightInstallHint();
        reason = `browser unavailable (${String(err?.message ?? err).split('\n')[0]}); ${fix}, and re-run`;
      }
    }

    const icon = { active: '✅', expired: '❌', uncertain: '⚠️' }[result];
    console.log(`${icon} ${result.padEnd(10)} ${api ? '(api) ' : '      '}${url}`);
    if (result !== 'active') console.log(`           ${reason}`);
    if (result === 'active') active++;
    else if (result === 'expired') expired++;
    else uncertain++;
    verdicts.push({ url, result, code, checkedAt: localStamp() });
  }

  if (headed) await headed.close();
  if (browser) await browser.close();

  console.log(`\nResults: ${active} active  ${expired} expired  ${uncertain} uncertain  (${viaApi} via API, no browser)`);
  const quietBlocks = takeSuppressedBlockCount();
  if (quietBlocks) console.log(`(${quietBlocks} tracker/analytics requests skipped: their host had no usable address, e.g. a DNS ad-blocker; not counted against any posting)`);

  // Close the loop: the verdict is the expensive part of this run and it used
  // to die with the process. `--no-record` leaves no trace, so the write is
  // skipped entirely rather than computed and thrown away.
  if (record) {
    const recorded = await recordExpiredVerdicts(verdicts);
    if (recorded > 0) console.log(`Recorded ${recorded} expired posting(s) in ${SCAN_HISTORY_PATH}`);
    try {
      await recordLivenessChecks(verdicts);
    } catch (err) {
      console.error(`Could not write ${LIVENESS_LOG_PATH}: ${err?.message ?? err}`);
    }
  }

  if (expired > 0 || uncertain > 0) process.exitCode = 1;
}

// Only run main() when invoked directly (`node check-liveness.mjs`), not when
// imported — the arg parsing above would otherwise read an importing test's argv.
if (isMainModule(import.meta.url)) {
  main().catch(err => {
    console.error('Fatal:', err.message);
    process.exitCode = 1;
  });
}
