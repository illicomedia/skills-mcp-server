import { MARKERS } from '../project-markers.js';
import type { StackAuditRule } from './types.js';

export const shellRule: StackAuditRule = {
  id: 'bash',
  name: 'Shell / Bash',
  match: (ctx) => ctx.stack.isBash,

  getQaScript: (ctx) => {
    const hasQaStandard = ctx.stack.hasMakefile || MARKERS.shellQaRunner.isFoundIn(ctx);
    return {
      name: 'qa:starter / shell quality gates declared',
      passed: hasQaStandard,
      details: hasQaStandard
        ? 'Shell project detected. Canonical QA available via scripts/qa.sh or Makefile (ShellCheck, bats).'
        : 'No scripts/qa.sh or Makefile found for Shell project.',
    };
  },

  getTypeCheck: (ctx) => {
    const hasTypeCheck = MARKERS.shellLint.isFoundIn(ctx) || ctx.stack.hasMakefile;
    return {
      name: 'static analysis configured (ShellCheck / shfmt)',
      passed: hasTypeCheck,
      details: hasTypeCheck
        ? 'Shell script static analysis or formatting runner detected.'
        : 'No .shellcheckrc or shell quality runner detected.',
    };
  },

  getTestSuite: (ctx) => {
    const hasTestSuite = MARKERS.scriptedTests.isFoundIn(ctx) || ctx.stack.hasMakefile;
    return {
      passed: hasTestSuite,
      details: 'Shell test runner or tests/ directory detected (tests not executed).',
    };
  },

  getLockfile: () => ({
    passed: true,
    severity: 'info',
    details: 'No dependency manifest detected; lockfile requirement not applicable.',
  }),
};
