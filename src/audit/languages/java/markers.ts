import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a Java project (Maven or Gradle), and those of its tests and dependency
 * manifests.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const JAVA_MARKERS = {
  project: new ProjectMarker({
    files: ['build.gradle', 'build.gradle.kts', 'gradlew', 'mvnw', 'pom.xml'],
  }),
  tests: new ProjectMarker({ files: ['build.gradle', 'pom.xml'], dirs: ['src/test', 'tests'] }),
  dependencyManifests: new ProjectMarker({
    files: ['build.gradle', 'gradle.lockfile', 'pom.xml'],
  }),
} as const satisfies Record<string, ProjectMarker>;
