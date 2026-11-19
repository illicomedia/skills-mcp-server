import { hasMakefileTestTarget } from '../evidence.js';
import { alwaysNamed, lockfileNotApplicable, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { SHARED_MARKERS } from '../shared/markers.js';

export const makefileRule: StackAuditRule = {
  id: 'makefile',
  name: 'Generic Makefile',
  match: (ctx) => ctx.stack.hasMakefile,

  getQaScript: () =>
    alwaysNamed(
      'qa:starter / makefile quality gates declared',
      'Makefile / scripts/qa.sh detected for canonical quality gate execution.',
    ),

  getTypeCheck: () =>
    namedOutcome(
      'type-check / static analysis configured',
      false,
      '',
      'No language-level type checker configured (Makefile alone is not static typing).',
    ),

  getTestSuite: (ctx) =>
    outcome(
      SHARED_MARKERS.scriptedTests.isFoundIn(ctx) || hasMakefileTestTarget(ctx),
      'Test suite configuration or Makefile test: target detected (tests not executed).',
      'No tests/ directory, scripts/test.sh, or Makefile test: target detected.',
    ),

  getLockfile: () => lockfileNotApplicable(),
};
