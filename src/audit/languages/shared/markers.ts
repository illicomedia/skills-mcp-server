import { defineMarkers } from '../../project-marker.js';

/** Markers several stacks share. */
export const SHARED_MARKERS = defineMarkers({
  scriptedTests: { files: ['scripts/test.sh'], dirs: ['test', 'tests'] },
});
