import { hasDeclaredLocalQa, hasMakefileTestTarget } from '../evidence.js';
import { lockfileNotApplicable, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { SHELL_MARKERS } from './markers.js';

export const shellRule: StackAuditRule = {
  id: 'bash',
  name: 'Shell / Bash',
  match: (ctx) => ctx.stack.isBash,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / shell quality gates declared',
      SHELL_MARKERS.qaRunner.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Shell quality gates declared (scripts/qa.sh or Makefile).',
      'No scripts/qa.sh or Makefile found for Shell project.',
    ),

  getTypeCheck: (ctx) =>
    namedOutcome(
      'static analysis configured (ShellCheck / shfmt)',
      SHELL_MARKERS.lint.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Shell script static analysis or quality runner detected.',
      'No .shellcheckrc, Makefile, or scripts/qa.sh found for Shell static analysis.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      SHELL_MARKERS.tests.isFoundIn(ctx) || hasMakefileTestTarget(ctx),
      'Shell test runner or tests/ directory detected (tests not executed).',
      'No scripts/test.sh, tests/, or Makefile test: target found for Shell project.',
    ),

  getLockfile: () => lockfileNotApplicable(),
};
