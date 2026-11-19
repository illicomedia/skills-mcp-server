import { hasDeclaredLocalQa, TEST_FILE_SCAN_DEPTH } from '../evidence.js';
import { alwaysNamed, lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { GO_MARKERS } from './markers.js';

export const goRule: StackAuditRule = {
  id: 'go',
  name: 'Go',
  match: (ctx) => ctx.stack.isGo,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / go quality gates declared',
      GO_MARKERS.qaConfig.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Go quality gates declared (golangci-lint/staticcheck, Makefile, or scripts/qa.sh).',
      'No golangci-lint/staticcheck config, Makefile, or scripts/qa.sh found for Go project.',
    ),

  getTypeCheck: () =>
    alwaysNamed(
      'compile-time type safety (go build)',
      'Go compiler enforces compile-time type safety.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      GO_MARKERS.tests.isFoundIn(ctx) ||
        ctx.findFiles(TEST_FILE_SCAN_DEPTH, (_rel, name) => name.endsWith('_test.go')).length > 0,
      'Go *_test.go files or tests/ directory detected (tests not executed).',
      'No *_test.go files or tests/ directory found for Go project.',
    ),

  getLockfile: (ctx) =>
    lockfileOutcome(
      GO_MARKERS.lockfile.isFoundIn(ctx),
      'go.sum present for reproducible dependency resolution.',
      'go.sum missing for Go module dependency resolution.',
    ),
};
