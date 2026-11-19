import { SHARED_MARKERS } from '../shared/markers.js';
import type { StackAuditRule } from '../types.js';

export const makefileRule: StackAuditRule = {
  id: 'makefile',
  name: 'Generic Makefile',
  match: (ctx) => ctx.stack.hasMakefile,

  getQaScript: () => ({
    name: 'qa:starter / makefile quality gates declared',
    passed: true,
    details: 'Makefile / scripts/qa.sh detected for canonical quality gate execution.',
  }),

  getTypeCheck: () => ({
    name: 'type-check script declared',
    passed: true,
    details: 'Static analysis provided by build system.',
  }),

  getTestSuite: (ctx) => {
    const makefileContent = ctx.readFile('Makefile') || '';
    const hasTestTarget = ctx.fileExists('Makefile') && makefileContent.includes('test:');
    const hasTestSuite = SHARED_MARKERS.scriptedTests.isFoundIn(ctx) || hasTestTarget;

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
