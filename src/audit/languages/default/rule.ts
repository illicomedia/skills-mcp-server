import { SHARED_MARKERS } from '../shared/markers.js';
import type { LanguageAuditRule } from '../types.js';

export const defaultRule: LanguageAuditRule = {
  id: 'default',
  name: 'Default / Generic',

  getQaScript: () => ({
    name: 'qa:starter or qa:standard script declared',
    passed: false,
    details: 'No qa:starter / qa:standard script in package.json.',
  }),

  getTypeCheck: () => ({
    name: 'type-check script declared',
    passed: false,
    details: 'No type-check or tsc script in package.json.',
  }),

  getTestSuite: (ctx) => {
    const hasTestSuite = SHARED_MARKERS.scriptedTests.isFoundIn(ctx);
    return {
      passed: hasTestSuite,
      details: hasTestSuite
        ? 'Test suite configuration or tests/ directory detected (tests not executed).'
        : 'No automated test runner script or tests/ directory detected.',
    };
  },

  getLockfile: () => ({
    passed: true,
    severity: 'info',
    details: 'No dependency manifest detected; lockfile requirement not applicable.',
  }),
};
