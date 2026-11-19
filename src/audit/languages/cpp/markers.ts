import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a C/C++ project, and those of its build system, tests and dependency pins.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const CPP_MARKERS = {
  project: new ProjectMarker({
    files: ['CMakeLists.txt', 'compile_commands.json', 'configure.ac', 'meson.build'],
  }),
  buildSystem: new ProjectMarker({ files: ['CMakeLists.txt'] }),
  tests: new ProjectMarker({ files: ['CTestTestfile.cmake'], dirs: ['test', 'tests'] }),
  dependencyPins: new ProjectMarker({ files: ['CPM.cmake', 'conan.lock', 'vcpkg.json'] }),
  conanManifest: new ProjectMarker({ files: ['conanfile.txt'] }),
} as const satisfies Record<string, ProjectMarker>;
