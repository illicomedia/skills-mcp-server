import { defineMarkers } from '../../project-marker.js';

export const JAVA_MARKERS = defineMarkers({
  project: { files: ['build.gradle', 'build.gradle.kts', 'gradlew', 'mvnw', 'pom.xml'] },
  gradleProject: { files: ['build.gradle', 'build.gradle.kts', 'gradlew'] },
  qaConfig: { files: ['checkstyle.xml', 'scripts/qa.sh'] },
  tests: { dirs: ['src/test', 'tests'] },
  lockfile: { files: ['gradle.lockfile'] },
});
