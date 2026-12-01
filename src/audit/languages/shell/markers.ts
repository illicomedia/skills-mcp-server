import { defineMarkers } from '../../project-marker.js';

export const SHELL_MARKERS = defineMarkers({
  tooling: { files: ['.shellcheckrc'], dirs: ['tests/bats'] },
  qaRunner: { files: ['scripts/qa.sh'] },
  lint: { files: ['.shellcheckrc'] },
  tests: { files: ['scripts/test.sh'], dirs: ['test', 'tests', 'tests/bats'] },
});

/** Folders whose shell scripts make a shell project ('.' is the project). */
export const SHELL_SOURCES = Object.freeze({
  dirs: Object.freeze(['.', 'scripts']),
  extension: '.sh',
});
