import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a Node.js project, and those of its type check, tests and lockfiles.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const NODE_MARKERS = {
  manifest: new ProjectMarker({ files: ['package.json'] }),
  typeCheckConfig: new ProjectMarker({ files: ['tsconfig.json'] }),
  tests: new ProjectMarker({
    files: [
      'jest.config.js',
      'jest.config.ts',
      'playwright.config.ts',
      'vitest.config.js',
      'vitest.config.mjs',
      'vitest.config.ts',
    ],
    dirs: ['test', 'tests'],
  }),
  lockfiles: new ProjectMarker({
    files: ['bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'],
    parentFiles: ['package-lock.json', 'pnpm-lock.yaml'],
  }),
} as const satisfies Record<string, ProjectMarker>;

/** package.json scripts that declare the QA gates, a type check, a test suite. */
export const NODE_SCRIPTS = {
  qa: ['qa:standard', 'qa:starter', 'test'],
  typeCheck: ['check', 'tsc', 'type-check'],
  tests: ['test', 'test:all', 'test:e2e', 'test:run', 'test:unit'],
} as const;
