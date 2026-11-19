/**
 * The only module of the server that touches the disk (decision D17): path checks, read helpers,
 * and write helpers that refuse any target outside the project root before acting. A test fails
 * if any other shipped module imports node:fs.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isBlockedSystemPath } from './system-paths.js';

// ---------------------------------------------------------------------------------------------
// Private helpers of the path checks, reads and writes below.

/** Credential stores under the home directory: never a project, nor anything inside them. */
const CREDENTIAL_STORES: readonly string[] = [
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

function getSensitiveUserDirs(): string[] {
  const home = os.homedir();
  return CREDENTIAL_STORES.map((store) => path.join(home, ...store.split('/')));
}

/** Refuses anything but a regular file: a device never ends, a named pipe blocks. */
function ensureRegularFile(stats: fs.Stats): void {
  if (!stats.isFile()) {
    throw new Error('not a regular file');
  }
}

/** Largest project file the server reads (.gitignore, package.json, SKILL.md, LICENSE, ...). */
const MAX_PROJECT_FILE_BYTES = 1_048_576; // 1 MiB

/**
 * For operations on a directory entry itself (remove, move, unlink): the entry must sit inside
 * root, and the folders above it must not lead outside through a symlink. The entry may itself be
 * a symlink: removing or moving a link never touches what it points to.
 */
function validateEntryInside(root: string, entry: string): void {
  const rel = path.relative(path.resolve(root), path.resolve(entry));
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Security restriction: '${entry}' is not inside project root '${root}'.`);
  }
  validateSafeWriteTarget(root, path.dirname(entry));
}

// ---------------------------------------------------------------------------------------------
// Path checks: what the server may read as a project, and where it may write.

/**
 * Validates and canonicalizes a project path, rejecting sensitive system directories,
 * credential stores, and non-directories.
 */
export function validateSafeProjectPath(projectPath: string, operationName: string): string {
  if (!projectPath || typeof projectPath !== 'string') {
    throw new Error(`[${operationName}] project_path must be a non-empty string.`);
  }

  const resolved = path.resolve(projectPath);

  // 1. Must exist and be a directory
  if (!fs.existsSync(resolved)) {
    throw new Error(`[${operationName}] Target directory does not exist: '${resolved}'.`);
  }

  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error(`[${operationName}] Target path is not a directory: '${resolved}'.`);
  }

  // 2. Resolve canonical realpath to prevent symlink traversal to sensitive areas
  const real = fs.realpathSync(resolved);

  // 3. Block system roots and core system folders (check both resolved path and symlink target)
  const normalized = path.normalize(resolved);
  if (isBlockedSystemPath(normalized) || isBlockedSystemPath(real)) {
    throw new Error(
      `[${operationName}] Security restriction: cannot target system directory '${normalized}'.`,
    );
  }

  // 4. Block sensitive credential stores (~/.ssh, ~/.aws, etc.)
  for (const sensitiveDir of getSensitiveUserDirs()) {
    if (
      normalized === sensitiveDir ||
      normalized.startsWith(`${sensitiveDir}${path.sep}`) ||
      real === sensitiveDir ||
      real.startsWith(`${sensitiveDir}${path.sep}`)
    ) {
      throw new Error(
        `[${operationName}] Security restriction: cannot target credential directory '${sensitiveDir}'.`,
      );
    }
  }

  return real;
}

/**
 * Validates that a target write directory stays safely inside the project root and is not escaped via symlinks.
 */
export function validateSafeWriteTarget(projectRoot: string, targetPath: string): void {
  const resolvedRoot = path.resolve(projectRoot);
  const resolvedTarget = path.resolve(targetPath);

  const rel = path.relative(resolvedRoot, resolvedTarget);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(
      `Security restriction: write target '${resolvedTarget}' escapes project root '${resolvedRoot}'.`,
    );
  }

  // Prevent symlink hijacking of parent folders
  let current = resolvedTarget;
  while (current.length >= resolvedRoot.length) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) {
      const real = fs.realpathSync(current);
      const realRel = path.relative(resolvedRoot, real);
      if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
        throw new Error(
          `Security restriction: symlink '${current}' points outside project root to '${real}'.`,
        );
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
}

// ---------------------------------------------------------------------------------------------
// Reads. The server reads the audited project, its own package files and the user's license
// folder; these helpers return safe defaults instead of throwing where callers expect a probe.

export type DirEntry = fs.Dirent;

export function exists(target: string): boolean {
  return fs.existsSync(target);
}

export function isDirectory(target: string): boolean {
  return fs.existsSync(target) && fs.statSync(target).isDirectory();
}

export function isSymbolicLink(target: string): boolean {
  return fs.lstatSync(target).isSymbolicLink();
}

export function realPath(target: string): string {
  return fs.realpathSync(target);
}

export function fileSize(target: string): number {
  return fs.statSync(target).size;
}

export function readText(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

/**
 * Reads a small file defensively: only a regular file is opened (a device such as
 * /dev/zero never ends, a named pipe blocks the open), and reading stops one byte past
 * `maxBytes` whatever size the file claims (files under /proc report size 0).
 */
export function readBytesBounded(file: string, maxBytes: number): Buffer {
  // Checked before opening, so a device is never opened at all; and checked again on the open
  // descriptor, because the path may be swapped for a pipe in between. O_NONBLOCK keeps that
  // open from blocking (it is 0 where the platform has no such flag; regular files ignore it).
  ensureRegularFile(fs.statSync(file));
  // biome-ignore lint/suspicious/noBitwiseOperators: open flags are a bit set, combined with |.
  const descriptor = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
  try {
    ensureRegularFile(fs.fstatSync(descriptor));
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = fs.readSync(descriptor, buffer, length, buffer.length - length, null);
      if (read === 0) {
        break;
      }
      length += read;
    }
    if (length > maxBytes) {
      throw new Error(`file exceeds ${maxBytes} bytes`);
    }
    return buffer.subarray(0, length);
  } finally {
    fs.closeSync(descriptor);
  }
}

/** Same bounds as `readBytesBounded`, decoded as UTF-8. */
export function readTextBounded(file: string, maxBytes: number): string {
  return readBytesBounded(file, maxBytes).toString('utf8');
}

/**
 * Reads a file of the audited project, which may be hostile: a regular file only (never a pipe
 * or a device) and at most 1 MiB. Callers treat a failure as "no usable file".
 */
export function readProjectText(file: string): string {
  return readTextBounded(file, MAX_PROJECT_FILE_BYTES);
}

export function listDir(directory: string): string[] {
  return fs.readdirSync(directory);
}

export function listDirEntries(directory: string): DirEntry[] {
  return fs.readdirSync(directory, { withFileTypes: true });
}

// ---------------------------------------------------------------------------------------------
// Writes. Each one checks its target with validateSafeWriteTarget first: a write outside the
// project root, or through a symlink leading outside it, throws before anything is touched.

export function makeDirInside(root: string, directory: string): void {
  validateSafeWriteTarget(root, directory);
  fs.mkdirSync(directory, { recursive: true });
}

export function writeTextInside(root: string, file: string, text: string): void {
  validateSafeWriteTarget(root, file);
  fs.writeFileSync(file, text, 'utf8');
}

/** Removes an entry (a symlink is removed as a link; rmSync never follows links). */
export function removeInside(root: string, target: string): void {
  validateEntryInside(root, target);
  fs.rmSync(target, { recursive: true, force: true });
}

/** Removes a symbolic link itself (never what it points to). */
export function unlinkInside(root: string, link: string): void {
  validateEntryInside(root, link);
  fs.unlinkSync(link);
}

/** Moves a directory entry (a symlink moves as a link); both locations must be inside root. */
export function renameInside(root: string, from: string, to: string): void {
  validateEntryInside(root, from);
  validateEntryInside(root, to);
  fs.renameSync(from, to);
}

export function copyDirInside(root: string, from: string, to: string): void {
  validateEntryInside(root, to);
  fs.cpSync(from, to, { recursive: true });
}
