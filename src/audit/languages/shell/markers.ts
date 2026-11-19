import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a shell project, and those of its QA runner and linter.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const SHELL_MARKERS = {
  tooling: new ProjectMarker({ files: ['.shellcheckrc'], dirs: ['tests/bats'] }),
  qaRunner: new ProjectMarker({ files: ['scripts/qa.sh'] }),
  lint: new ProjectMarker({ files: ['.shellcheckrc'] }),
} as const satisfies Record<string, ProjectMarker>;

/** Folders whose .sh scripts make a shell project. */
export const SHELL_SOURCES = { dirs: ['.', 'scripts'], extension: '.sh' } as const;
