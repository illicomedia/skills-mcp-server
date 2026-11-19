import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a PHP project, and those of its static analysis, tests and lockfile.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const PHP_MARKERS = {
  manifest: new ProjectMarker({ files: ['composer.json'] }),
  staticAnalysis: new ProjectMarker({
    files: ['phpstan.neon', 'phpstan.neon.dist', 'psalm.xml'],
  }),
  tests: new ProjectMarker({
    files: ['pest.php', 'phpunit.xml', 'phpunit.xml.dist'],
    dirs: ['tests'],
  }),
  lockfile: new ProjectMarker({ files: ['composer.lock'] }),
} as const satisfies Record<string, ProjectMarker>;

/** Folders whose .php files make a PHP project without a composer.json. */
export const PHP_SOURCES = { dirs: ['.', 'api', 'public/api', 'src'], extension: '.php' } as const;
