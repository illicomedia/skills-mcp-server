import { defineMarkers } from '../../project-marker.js';

export const CPP_MARKERS = defineMarkers({
  project: { files: ['CMakeLists.txt', 'compile_commands.json', 'configure.ac', 'meson.build'] },
  buildSystem: { files: ['CMakeLists.txt', 'meson.build'] },
  tests: { files: ['CTestTestfile.cmake'], dirs: ['test', 'tests'] },
  dependencyPins: { files: ['CPM.cmake', 'conan.lock', 'vcpkg.json'] },
  conanManifest: { files: ['conanfile.txt'] },
});
