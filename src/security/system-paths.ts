/**
 * System and credential locations a project can never be (pure path logic, no disk access).
 * Paths are compared lower-case with "/" separators, so Windows paths, WSL mounts of Windows
 * drives and case-insensitive filesystems (macOS, Windows) are covered by the same lists.
 */

import path from 'node:path';

const BACKSLASHES = /\\/gu;
const TRAILING_SLASHES = /\/+$/u;
const POSIX_EXACT = new Set<string>(['/', '/root', '/usr']);
const POSIX_TREES: readonly string[] = [
  '/bin',
  '/sbin',
  '/boot',
  '/dev',
  '/etc',
  '/proc',
  '/sys',
  '/lib',
  '/lib64',
  '/usr/bin',
  '/usr/sbin',
  '/usr/lib',
  '/usr/lib64',
  '/usr/libexec',
  '/var/run',
  // macOS
  '/system',
  '/library',
  '/private/etc',
  '/private/var/run',
];
const WINDOWS_TREES: readonly string[] = [
  '/windows',
  '/program files',
  '/program files (x86)',
  '/programdata',
];

/**
 * Credential stores under the home directory: never a project, nor anything inside them.
 * Relative to the home directory, with "/" separators.
 */
const CREDENTIAL_STORE_SEGMENTS: readonly string[] = [
  '.ssh',
  '.aws',
  '.gnupg',
  '.azure',
  '.kube',
  '.docker',
  '.config/gcloud',
  '.config/gh',
  '.password-store',
  '.oci',
  'Library/Keychains',
];

/** "c:/x" (Windows) or "/mnt/c/x" (WSL): the drive's path ("/x"), or null for another path. */
const DRIVE_PATH = /^(?:[a-z]:|\/mnt\/[a-z])(?<rest>\/.*)?$/u;

function isUnder(candidate: string, tree: string): boolean {
  return candidate === tree || candidate.startsWith(`${tree}/`);
}

/** Lower-case "/", no trailing slash (empty becomes "/"). */
function normalizePathKey(candidate: string): string {
  const lowered = candidate.replace(BACKSLASHES, '/').toLowerCase().replace(TRAILING_SLASHES, '');
  return lowered === '' ? '/' : lowered;
}

/**
 * Whether a path is a system directory: a system root itself (`/`, `/usr`, `/root`, a drive
 * root) or anything inside a system tree (`/etc/ssh`, `/usr/bin`, `C:\Windows\System32`,
 * `/mnt/c/Windows`). Whole-tree blocks stop at the system folders: `/usr/local/src`,
 * `/root/project` or `/mnt/c/Users/me/project` stay usable.
 */
function isBlockedSystemPath(candidate: string): boolean {
  if (candidate === '') {
    return false;
  }
  const normalized = normalizePathKey(candidate);
  const drive = DRIVE_PATH.exec(normalized);
  if (drive) {
    const rest = drive.groups?.rest ?? '/';
    return rest === '/' || WINDOWS_TREES.some((tree) => isUnder(rest, tree));
  }
  return POSIX_EXACT.has(normalized) || POSIX_TREES.some((tree) => isUnder(normalized, tree));
}

/**
 * The absolute credential-store path that contains `candidate`, or null. Pure string logic
 * (`homeDir` is the absolute home path to resolve against).
 */
function credentialStoreHit(candidate: string, homeDir: string): string | null {
  if (candidate === '' || homeDir === '') {
    return null;
  }
  const normalized = normalizePathKey(candidate);
  // A home at "/" (daemon users, containers run with an unmapped UID) still has stores: /.ssh.
  const home = normalizePathKey(homeDir);
  for (const segment of CREDENTIAL_STORE_SEGMENTS) {
    const storeKey = normalizePathKey(path.posix.join(home, segment));
    if (isUnder(normalized, storeKey)) {
      return path.join(homeDir, ...segment.split('/'));
    }
  }
  return null;
}

/** Whether `candidate` is a known credential store under `homeDir`, or anything inside one. */
function isSensitiveUserPath(candidate: string, homeDir: string): boolean {
  return credentialStoreHit(candidate, homeDir) !== null;
}

export { CREDENTIAL_STORE_SEGMENTS, credentialStoreHit, isBlockedSystemPath, isSensitiveUserPath };
