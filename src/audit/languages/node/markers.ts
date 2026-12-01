import { defineMarkers } from '../../project-marker.js';

export const NODE_MARKERS = defineMarkers({
  manifest: { files: ['package.json'] },
  typeCheckConfig: { files: ['jsconfig.json', 'tsconfig.json'] },
  tests: {
    files: [
      'jest.config.cjs',
      'jest.config.js',
      'jest.config.mjs',
      'jest.config.ts',
      'playwright.config.ts',
      'vitest.config.cjs',
      'vitest.config.js',
      'vitest.config.mjs',
      'vitest.config.ts',
    ],
    dirs: ['test', 'tests'],
  },
  lockfiles: {
    files: ['bun.lock', 'bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'],
    parentFiles: ['package-lock.json', 'pnpm-lock.yaml'],
  },
});

/** package.json scripts that count as each check. */
export const NODE_SCRIPTS = Object.freeze({
  qa: Object.freeze(['qa:standard', 'qa:starter', 'test']),
  typeCheck: Object.freeze(['check', 'tsc', 'type-check']),
  tests: Object.freeze(['test', 'test:all', 'test:e2e', 'test:run', 'test:unit']),
});
