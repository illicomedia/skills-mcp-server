import path from 'node:path';
import {
  copyDirInside,
  makeDirInside,
  removeInside,
  renameInside,
  unlinkInside,
  validateSafeProjectPath,
  validateSafeWriteTarget,
  writeTextInside,
} from './path-guard.js';

/**
 * A project folder the server may write to. It is built only from a path that passed
 * `validateSafeProjectPath` (an existing folder, not a system folder or a credential store), so
 * holding one is proof of that check; every write stays inside it, symlinks included.
 */
export class ProjectRoot {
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
