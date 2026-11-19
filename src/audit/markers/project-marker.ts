import type { MarkerPaths, ProjectProbes } from './project-marker.types.js';

export type { MarkerPaths, ProjectProbes } from './project-marker.types.js';

/**
 * Files and folders whose presence marks something in a project: a test suite, a lockfile, a
 * license. Catalogs live in JSON (markers/project-markers.json, languages/<stack>/markers.json)
 * and are loaded via markers/load.ts.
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
    if (!project.parentFileExists) {
      throw new Error('This marker lists parent-folder files: it needs a parent-folder probe.');
    }
    // Call through the object: class methods lose `this` when destructured.
    return this.parentFiles.some((file) => project.parentFileExists?.(file));
  }

  #hasDir(project: ProjectProbes): boolean {
    return this.dirs.some((dir) => project.hasDir(dir));
  }
}
