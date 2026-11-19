import { ProjectMarker } from '../../project-marker.js';

/**
 * Markers several stacks share: a scripted test suite (shell, Makefile, default).
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const SHARED_MARKERS = {
  scriptedTests: new ProjectMarker({ files: ['scripts/test.sh'], dirs: ['test', 'tests'] }),
} as const satisfies Record<string, ProjectMarker>;
