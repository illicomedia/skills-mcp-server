/**
 * Files and folders whose presence marks something in a project: a test suite, a lockfile, a
 * license. The data lives in `project-markers.ts` and in each stack's `languages/<stack>/markers.ts`,
 * written with `defineMarkers`; the checks name a marker and spell no path out.
 */

import type { AuditContext } from './context.types.js';

/** The paths a marker is made of; any list can be left out. */
interface MarkerPaths {
  /** Files at the project root. */
  readonly files?: readonly string[];
  /** Files looked for in the parent folders, up to the repository root (a monorepo's root). */
  readonly parentFiles?: readonly string[];
  /** Folders at the project root. */
  readonly dirs?: readonly string[];
  /** Folders whose files of one extension mark the project ('.' is the project itself). */
  readonly sources?: SourceFiles;
}

/** Files of an extension in some folders: `.php` files in `api/`, `.sh` files at the root. */
interface SourceFiles {
  readonly dirs: readonly string[];
  readonly extension: string;
}

/**
 * How a marker looks at a project: the audit context, or the probes it is built from. The
 * parent-folder probe is needed only by a marker that lists parent-folder files, the folder
 * listing only by a marker that lists sources.
 */
type ProjectProbes = Pick<AuditContext, 'fileExists' | 'hasDir'> &
  Partial<Pick<AuditContext, 'parentFileExists' | 'readDir'>>;

class ProjectMarker {
  readonly files: readonly string[];
  readonly parentFiles: readonly string[];
  readonly dirs: readonly string[];
  readonly sources: SourceFiles | undefined;

  constructor({ files = [], parentFiles = [], dirs = [], sources }: MarkerPaths) {
    this.files = Object.freeze([...files]);
    this.parentFiles = Object.freeze([...parentFiles]);
    this.dirs = Object.freeze([...dirs]);
    this.sources =
      sources === undefined
        ? undefined
        : Object.freeze({ dirs: Object.freeze([...sources.dirs]), extension: sources.extension });
    Object.freeze(this);
  }

  /** True when the project holds any of these files or folders. */
  isFoundIn(project: ProjectProbes): boolean {
    return (
      this.#hasFile(project) ||
      this.#hasParentFile(project) ||
      this.#hasDir(project) ||
      this.#hasSources(project)
    );
  }

  #hasFile(project: ProjectProbes): boolean {
    return this.files.some((file) => project.fileExists(file));
  }

  #hasParentFile(project: ProjectProbes): boolean {
    if (this.parentFiles.length === 0) {
      return false;
    }
    if (!project.parentFileExists) {
      throw new Error('This marker lists parent-folder files: it needs a parent-folder probe.');
    }
    // Call through the object: class methods lose `this` when destructured.
    return this.parentFiles.some((file) => project.parentFileExists?.(file));
  }

  #hasDir(project: ProjectProbes): boolean {
    return this.dirs.some((dir) => project.hasDir(dir));
  }

  #hasSources(project: ProjectProbes): boolean {
    if (this.sources === undefined) {
      return false;
    }
    const { dirs, extension } = this.sources;
    if (project.readDir === undefined) {
      throw new Error('This marker lists sources: it needs a folder listing probe.');
    }
    // Bound to the project: a class method loses `this` when taken off its object.
    const readDir = project.readDir.bind(project);
    return dirs.some((dir) => readDir(dir).some((name) => name.endsWith(extension)));
  }
}

/** A frozen set of named markers: a typo in a marker name is a compile error. */
function defineMarkers<Name extends string>(
  paths: Readonly<Record<Name, MarkerPaths>>,
): Readonly<Record<Name, ProjectMarker>> {
  const markers = {} as Record<Name, ProjectMarker>;
  for (const name of Object.keys(paths) as Name[]) {
    markers[name] = new ProjectMarker(paths[name]);
  }
  return Object.freeze(markers);
}

export type { ProjectProbes };
export { defineMarkers, ProjectMarker };
