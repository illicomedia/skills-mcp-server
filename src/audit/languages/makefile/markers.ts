import { ProjectMarker } from '../../project-marker.js';

/**
 * The build runners that make a generic Makefile project.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const MAKEFILE_MARKERS = {
  buildRunners: new ProjectMarker({ files: ['Makefile', 'justfile', 'scripts/qa.sh'] }),
} as const satisfies Record<string, ProjectMarker>;
