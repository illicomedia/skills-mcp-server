import { hasDeclaredLocalQa, hasMakefileTestTarget } from '../evidence.js';
import { lockfileNotApplicable, namedOutcome, outcome } from '../outcomes.js';
import type { LanguageAuditRule } from '../rule.types.js';
import { SHARED_MARKERS } from '../shared/markers.js';

export const defaultRule: LanguageAuditRule = {
  id: 'default',
  name: 'Default / Generic',

  getQaScript: (ctx) =>
    namedOutcome(
      'local QA runner declared',
      hasDeclaredLocalQa(ctx),
      'Local QA runner detected (Makefile or scripts/qa.sh).',
      'No Makefile or scripts/qa.sh found for local quality gates.',
    ),

  getTypeCheck: () =>
    namedOutcome(
      'type-check / static analysis configured',
      false,
      '',
      'No language-level type checker or static analysis configuration detected.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      SHARED_MARKERS.scriptedTests.isFoundIn(ctx) || hasMakefileTestTarget(ctx),
      'Test suite configuration or tests/ directory detected (tests not executed).',
      'No automated test runner script, tests/ directory, or Makefile test: target detected.',
    ),

  getLockfile: () => lockfileNotApplicable(),
};
