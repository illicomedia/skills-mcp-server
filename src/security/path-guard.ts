/**
 * The only module of the server that touches the disk (decision D17): path checks, read helpers,
 * and write helpers that refuse any target outside the project root before acting. A test fails
 * if any other shipped module imports node:fs.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { credentialStoreHit, isBlockedSystemPath } from './system-paths.js';

/** A directory entry from listDirEntries (node:fs Dirent). */
type DirEntry = fs.Dirent;

/** Largest project file the server reads (.gitignore, package.json, SKILL.md, LICENSE, ...). */
const MAX_PROJECT_FILE_BYTES = 1_048_576; // 1 MiB

/** Relative path of `target` from `root` (both resolved). */
function relativeToRoot(root: string, target: string): string {
  return path.relative(path.resolve(root), path.resolve(target));
}

/** True when `target` is outside `root` (or an absolute relative escape). */
function escapesRoot(root: string, target: string): boolean {
  const rel = relativeToRoot(root, target);
  return rel.startsWith('..') || path.isAbsolute(rel);
}

/** True when `target` is a proper descendant of `root` (not the root itself). */
function isStrictlyInside(root: string, target: string): boolean {
  const rel = relativeToRoot(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Refuses anything but a regular file: a device never ends, a named pipe blocks. */
function ensureRegularFile(stats: fs.Stats): void {
  if (!stats.isFile()) {
    throw new Error('not a regular file');
  }
}

/**
 * For operations on a directory entry itself (remove, move, unlink): the entry must sit inside
 * root, and the folders above it must not lead outside through a symlink. The entry may itself be
 * a symlink: removing or moving a link never touches what it points to.
 */
function validateEntryInside(root: string, entry: string): void {
  if (!isStrictlyInside(root, entry)) {
    throw new Error(`Security restriction: '${entry}' is not inside project root '${root}'.`);
  }
  validateSafeWriteTarget(root, path.dirname(entry));
}

/**
 * Validates and canonicalizes a project path, rejecting sensitive system directories,
 * credential stores, and non-directories.
 */
function validateSafeProjectPath(projectPath: string, operationName: string): string {
  if (!projectPath || typeof projectPath !== 'string') {
    throw new Error(`[${operationName}] project_path must be a non-empty string.`);
  }

  const resolved = path.resolve(projectPath);

  if (!fs.existsSync(resolved)) {
    throw new Error(`[${operationName}] Target directory does not exist: '${resolved}'.`);
  }

  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error(`[${operationName}] Target path is not a directory: '${resolved}'.`);
  }

  const real = fs.realpathSync(resolved);
  const normalized = path.normalize(resolved);
  const home = os.homedir();

  if (isBlockedSystemPath(normalized) || isBlockedSystemPath(real)) {
    throw new Error(
      `[${operationName}] Security restriction: cannot target system directory '${normalized}'.`,
    );
  }

  const credentialHit = credentialStoreHit(normalized, home) ?? credentialStoreHit(real, home);
  if (credentialHit) {
    throw new Error(
      `[${operationName}] Security restriction: cannot target credential directory '${credentialHit}'.`,
    );
  }

  return real;
}

/**
 * Validates that a target write directory stays safely inside the project root and is not escaped via symlinks.
 */
function validateSafeWriteTarget(projectRoot: string, targetPath: string): void {
  const resolvedRoot = path.resolve(projectRoot);
  const resolvedTarget = path.resolve(targetPath);

  if (escapesRoot(resolvedRoot, resolvedTarget)) {
    throw new Error(
      `Security restriction: write target '${resolvedTarget}' escapes project root '${resolvedRoot}'.`,
    );
  }

  let current = resolvedTarget;
  while (current.length >= resolvedRoot.length) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) {
      const real = fs.realpathSync(current);
      if (escapesRoot(resolvedRoot, real)) {
        throw new Error(
          `Security restriction: symlink '${current}' points outside project root to '${real}'.`,
        );
      }
    }
    // Stop at the project root: never walk into its parents (dirname('/') === '/' otherwise).
    if (current === resolvedRoot) {
      break;
    }
    current = path.dirname(current);
  }
}

function exists(target: string): boolean {
  return fs.existsSync(target);
}

/** Whether `target` is a folder (or a link to one). Anything that cannot be checked is not. */
function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function isSymbolicLink(target: string): boolean {
  return fs.lstatSync(target).isSymbolicLink();
}

function realPath(target: string): string {
  return fs.realpathSync(target);
}

function fileSize(target: string): number {
  return fs.statSync(target).size;
}

function readText(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

/**
 * Reads a small file defensively: only a regular file is opened (a device such as
 * /dev/zero never ends, a named pipe blocks the open), and reading stops one byte past
 * `maxBytes` whatever size the file claims (files under /proc report size 0).
 */
function readBytesBounded(file: string, maxBytes: number): Buffer {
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
function readTextBounded(file: string, maxBytes: number): string {
  return readBytesBounded(file, maxBytes).toString('utf8');
}

/**
 * Reads a file of the audited project, which may be hostile: a regular file only (never a pipe
 * or a device) and at most 1 MiB. Callers treat a failure as "no usable file".
 */
function readProjectText(file: string): string {
  return readTextBounded(file, MAX_PROJECT_FILE_BYTES);
}

function listDir(directory: string): string[] {
  return fs.readdirSync(directory);
}

function listDirEntries(directory: string): DirEntry[] {
  return fs.readdirSync(directory, { withFileTypes: true });
}

function makeDirInside(root: string, directory: string): void {
  validateSafeWriteTarget(root, directory);
  fs.mkdirSync(directory, { recursive: true });
}

function writeTextInside(root: string, file: string, text: string): void {
  validateSafeWriteTarget(root, file);
  fs.writeFileSync(file, text, 'utf8');
}

/** Removes an entry (a symlink is removed as a link; rmSync never follows links). */
function removeInside(root: string, target: string): void {
  validateEntryInside(root, target);
  fs.rmSync(target, { recursive: true, force: true });
}

/** Removes a symbolic link itself (never what it points to). */
function unlinkInside(root: string, link: string): void {
  validateEntryInside(root, link);
  fs.unlinkSync(link);
}

/** Moves a directory entry (a symlink moves as a link); both locations must be inside root. */
function renameInside(root: string, from: string, to: string): void {
  validateEntryInside(root, from);
  validateEntryInside(root, to);
  fs.renameSync(from, to);
}

function copyDirInside(root: string, from: string, to: string): void {
  validateEntryInside(root, to);
  fs.cpSync(from, to, { recursive: true });
}

/**
 * A project folder the server may write to. Built only from a path that passed
 * `validateSafeProjectPath`, so holding one is proof of that check; every write stays inside it,
 * symlinks included. The only public write API (helpers above stay module-private).
 */
class ProjectRoot {
  /** The project's canonical path (symlinks resolved). */
  readonly path: string;

  /** Checks `projectPath` for `operation` (named in the error); throws when it is not safe. */
  constructor(projectPath: string, operation: string) {
    this.path = validateSafeProjectPath(projectPath, operation);
  }

  /** The absolute path of `parts` under the project. */
  join(...parts: string[]): string {
    return path.join(this.path, ...parts);
  }

  /** Throws unless `target` stays inside the project, through no symlink that leaves it. */
  checkWriteTarget(target: string): void {
    validateSafeWriteTarget(this.path, target);
  }

  makeDir(directory: string): void {
    makeDirInside(this.path, directory);
  }

  writeText(file: string, text: string): void {
    writeTextInside(this.path, file, text);
  }

  /** Removes an entry (a symlink as a link: what it points to is never touched). */
  remove(target: string): void {
    removeInside(this.path, target);
  }

  /** Removes a symbolic link itself, never what it points to. */
  unlink(link: string): void {
    unlinkInside(this.path, link);
  }

  /** Moves an entry within the project (a symlink moves as a link). */
  rename(from: string, to: string): void {
    renameInside(this.path, from, to);
  }

  copyDir(from: string, to: string): void {
    copyDirInside(this.path, from, to);
  }
}

export type { DirEntry };
export {
  exists,
  fileSize,
  isDirectory,
  isSymbolicLink,
  listDir,
  listDirEntries,
  ProjectRoot,
  readProjectText,
  readText,
  readTextBounded,
  realPath,
  validateSafeProjectPath,
};
