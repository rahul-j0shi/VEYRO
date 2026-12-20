import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PROFILE_DIR = process.env.VEYRO_PROFILE || join(REPO_ROOT, 'profile');
export const ENGINE_DIR = join(REPO_ROOT, 'vendor', 'career-ops');
export const EXPORTS_DIR = join(REPO_ROOT, 'exports');
export const DATA_DIR = process.env.VEYRO_DATA || join(REPO_ROOT, 'data');
