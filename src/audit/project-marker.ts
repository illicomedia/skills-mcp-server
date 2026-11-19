import type { AuditContext } from './types.js';

/** The paths a marker is made of; any list can be left out. */
export interface MarkerPaths {
  /** Files at the project root. */
  readonly files?: readonly string[];
  /** Files looked for in the parent folders, up to the repository root (a monorepo's root). */
  readonly parentFiles?: readonly string[];
  /** Folders at the project root. */
  readonly dirs?: readonly string[];
}

/**
 * How a marker looks at a project: the audit context, or the probes it is built from. The
 * parent-folder probe is needed only by a marker that lists parent-folder files.
 */
export type ProjectProbes = Pick<AuditContext, 'fileExists' | 'hasDir'> &
  Partial<Pick<AuditContext, 'parentFileExists'>>;

/**
 * Files and folders whose presence marks something in a project: a test suite, a lockfile, a
 * license. The audit's markers are data (project-markers.ts, and each stack's
 * languages/<stack>/markers.ts); each one tells whether a project holds it.
 */
export class ProjectMarker {
  readonly files: readonly string[];
  readonly parentFiles: readonly string[];
  readonly dirs: readonly string[];

  constructor({ files = [], parentFiles = [], dirs = [] }: MarkerPaths) {
    this.files = files;
    this.parentFiles = parentFiles;
    this.dirs = dirs;
  }

  /** True when the project holds any of these files or folders. */
  isFoundIn(project: ProjectProbes): boolean {
    return this.#hasFile(project) || this.#hasParentFile(project) || this.#hasDir(project);
  }

  #hasFile(project: ProjectProbes): boolean {
    return this.files.some((file) => project.fileExists(file));
  }

  #hasParentFile(project: ProjectProbes): boolean {
    if (this.parentFiles.length === 0) {
      return false;
    }
    const { parentFileExists } = project;
    if (!parentFileExists) {
      throw new Error('This marker lists parent-folder files: it needs a parent-folder probe.');
    }
    return this.parentFiles.some((file) => parentFileExists(file));
  }

  #hasDir(project: ProjectProbes): boolean {
    return this.dirs.some((dir) => project.hasDir(dir));
  }
}
