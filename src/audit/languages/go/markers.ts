import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a Go module, and its checksum file.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const GO_MARKERS = {
  manifest: new ProjectMarker({ files: ['go.mod'] }),
  lockfile: new ProjectMarker({ files: ['go.sum'] }),
} as const satisfies Record<string, ProjectMarker>;
