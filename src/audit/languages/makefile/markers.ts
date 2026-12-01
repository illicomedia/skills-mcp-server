import { defineMarkers } from '../../project-marker.js';

export const MAKEFILE_MARKERS = defineMarkers({
  buildRunners: { files: ['Makefile', 'justfile', 'scripts/qa.sh'] },
});
