import { defineMarkers } from '../../project-marker.js';

export const SHELL_MARKERS = defineMarkers({
  /** A shell project: its tooling, or shell scripts at the root or in scripts/. */
  project: {
    files: ['.shellcheckrc'],
    dirs: ['tests/bats'],
    sources: { dirs: ['.', 'scripts'], extension: '.sh' },
  },
  qaRunner: { files: ['scripts/qa.sh'] },
  lint: { files: ['.shellcheckrc'] },
  tests: { files: ['scripts/test.sh'], dirs: ['test', 'tests', 'tests/bats'] },
});
