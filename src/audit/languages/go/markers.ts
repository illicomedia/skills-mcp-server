import { defineMarkers } from '../../project-marker.js';

export const GO_MARKERS = defineMarkers({
  manifest: { files: ['go.mod'] },
  qaConfig: {
    files: [
      '.golangci.yaml',
      '.golangci.yml',
      '.staticcheck.conf',
      'golangci.yaml',
      'golangci.yml',
      'staticcheck.conf',
    ],
  },
  tests: { dirs: ['tests'] },
  lockfile: { files: ['go.sum'] },
});
