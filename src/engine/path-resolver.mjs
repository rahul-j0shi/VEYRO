import { resolve, dirname, join, basename, parse, sep, isAbsolute } from 'path';
import { fileURLToPath } from 'url';
import { existsSync, realpathSync } from 'fs';
import { PROFILE_DIR } from '../config/paths.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The folder every engine script reads and writes user data in: the profile
 * folder VEYRO itself uses (VEYRO_PROFILE, else <repo>/profile).
 *
 * @returns {string} Absolute path to the data root
 */
export function getDataRoot() {
  return resolve(PROFILE_DIR);
}

/**
 * True when VEYRO_PROFILE_YML names a profile. Callers that must tell "an
 * override is set" from "none" use this instead of comparing paths: an override
 * may name the data-root profile itself.
 *
 * @returns {boolean}
 */
export function hasProfileOverride() {
  return Boolean(process.env.VEYRO_PROFILE_YML?.trim());
}

/**
 * Returns the path to the user's config/profile.yml.
 * Priority: rootDir argument > process.env.VEYRO_PROFILE_YML > data root.
 * A relative override resolves against the working directory, like the other
 * lane variables (VEYRO_PORTALS, VEYRO_PIPELINE, VEYRO_SCAN_HISTORY).
 *
 * Every reader of the profile resolves it here. The override used to be
 * copied by hand into a handful of modules while the rest built the data-root
 * path themselves, so one install could read two different profiles.
 * A caller that passes its own rootDir has already said which workspace it
 * means, so the environment does not redirect it.
 *
 * @param {string} [rootDir] Explicit workspace root, when the caller has one
 * @returns {string} Path to the profile file: absolute unless the caller passed a relative rootDir
 */
export function getProfilePath(rootDir) {
  if (rootDir) return join(rootDir, 'config', 'profile.yml');
  const override = process.env.VEYRO_PROFILE_YML?.trim();
  return override ? resolve(override) : join(getDataRoot(), 'config', 'profile.yml');
}

/**
 * Canonicalize a tracker path: absolute + realpath (macOS's symlinked tmpdir
 * among others). This must be applied by EVERY resolver of the same tracker:
 * two implementations briefly coexisted, the un-canonicalized one derived
 * different lock paths (/var vs /private/var) for the same file, and shared
 * writer exclusion silently broke. This module is the single source of truth;
 * tracker-utils.mjs re-exports from here so both import paths agree.
 * Deliberately dependency-light (fs/path only): test fixtures copy this file
 * standalone next to the scripts they exercise.
 */
export function canonicalizeTrackerPath(path) {
  const absolutePath = resolve(path);
  // A tracker that does not exist yet (first merge) still gets the identity it
  // will have once created: resolve the nearest existing ancestor and keep the
  // rest as written. Returning the lexical path here made the lock key differ
  // before and after creation whenever an ancestor (e.g. data/) is a symlink.
  let existing = absolutePath;
  const missing = [];
  for (;;) {
    try {
      return join(realpathSync(existing), ...missing);
    } catch {
      const parent = dirname(existing);
      if (parent === existing) return absolutePath;
      missing.unshift(basename(existing));
      existing = parent;
    }
  }
}

/**
 * The spelling the Go dashboard canonicalizes a path to, for the tracker lock.
 *
 * Only the lock may use it. Every other path in the repository is compared with
 * realpathSync() spellings, so returning it from canonicalizeTrackerPath() made
 * a short %TEMP% fail containment and backup-path checks across the tracker
 * scripts.
 *
 * @param {string} path - An absolute path, already through realpathSync.
 * @returns {string} The path with each component as the filesystem stores it on
 *   Windows; unchanged elsewhere.
 */
export function storedSpelling(path) {
  return process.platform === 'win32' ? namesAsStoredOnWindows(path) : path;
}

/**
 * Spell each component of a Windows path the way the filesystem stores it.
 *
 * realpathSync() resolves links but keeps a component as it was written, so an
 * 8.3 short name (`C:\Users\RUNNER~1\...`, which %TEMP% often is) stays short.
 * The Go dashboard canonicalizes with filepath.EvalSymlinks, which writes the
 * long name, and the lock name is a hash of the path string: the two languages
 * derived two lock directories for one tracker and stopped excluding each other.
 * realpathSync.native() would expand the short name, but it also
 * resolves a `subst` drive to the directory behind it, which Go keeps as
 * written, so it would trade this divergence for another. Only each
 * component's own name is taken from it; the drive or share stays as given,
 * except that a drive letter is upper-cased, as EvalSymlinks writes it
 * (realpathSync keeps `c:\` as it was typed).
 *
 * @param {string} path - An absolute path with no links left in it.
 * @returns {string}
 */
function namesAsStoredOnWindows(path) {
  const { root } = parse(path);
  let out = /^[a-z]:/.test(root) ? root[0].toUpperCase() + root.slice(1) : root;
  for (const part of path.slice(root.length).split(sep).filter(Boolean)) {
    let name = part;
    try {
      name = basename(realpathSync.native(join(out, part)));
    } catch {
      // Unreadable here: keep the component as realpathSync wrote it.
    }
    out = join(out, name);
  }
  return out;
}

/**
 * Returns the canonical path to the tracker applications.md file for reading.
 * Priority: process.env.VEYRO_TRACKER > root/data/applications.md > root/applications.md.
 * Relative overrides are anchored to this codebase, not cwd or rootDir.
 *
 * @param {string} rootDir The VEYRO data root directory
 * @returns {string} Canonical absolute path to the tracker file
 */
export function resolveTrackerPath(rootDir) {
  return canonicalizeTrackerPath(rawTrackerPath(rootDir));
}

/**
 * The tracker path before canonicalization: the lexical location, with no
 * symlink along the path resolved. resolveTrackerPath() realpaths this for the
 * lock key, but workspace derivation uses the raw form instead (see
 * resolveWorkspaceRootFor) so a symlinked `data/` does not realpath the
 * workspace out of the repo.
 * A relative VEYRO_TRACKER is anchored to this codebase before any
 * consumer derives a workspace or link directory from it.
 *
 * @param {string} rootDir The VEYRO data root directory
 * @returns {string} Uncanonicalized tracker path
 */
export function rawTrackerPath(rootDir) {
  const env = process.env.VEYRO_TRACKER?.trim();
  return env
    ? resolve(__dirname, env)
    : existsSync(join(rootDir, 'data/applications.md'))
      ? join(rootDir, 'data/applications.md')
      : join(rootDir, 'applications.md');
}

/**
 * A relative report, CV or JD-text path, resolved the way the modes write it.
 * The modes pass `reports/{###}-….md` and `jds/{slug}.md` relative to the data
 * root, which is not the process's working directory when the user layer lives
 * elsewhere (VEYRO_PROFILE).
 *
 * A bare relative path therefore always means the data root, whether or not
 * the file is there. Falling back to the working directory when the data root
 * lacks the file would score a stale copy left in the checkout (say, from
 * before the user layer moved out) instead of saying the report is missing.
 * A path that starts with `./` or `../` names the working directory on
 * purpose, so it resolves there. With no data root, the working directory is
 * used, as before.
 *
 * @param {string} arg
 * @param {string} root
 * @returns {string}
 */
export function resolveUserPath(arg, root) {
  if (isAbsolute(arg)) return arg;
  if (!root || /^\.\.?(?:[\\/]|$)/.test(arg)) return join(process.cwd(), arg);
  return join(root, arg);
}
