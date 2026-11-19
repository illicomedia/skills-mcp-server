import { hasDeclaredLocalQa, TEST_FILE_SCAN_DEPTH } from '../evidence.js';
import { alwaysNamed, lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { RUST_MARKERS } from './markers.js';

export const rustRule: StackAuditRule = {
  id: 'rust',
  name: 'Rust',
  match: (ctx) => ctx.stack.isRust,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / cargo quality gates declared',
      RUST_MARKERS.qaConfig.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Rust quality gates declared (clippy/rustfmt/deny, Makefile, or scripts/qa.sh).',
      'No clippy/rustfmt/deny config, Makefile, or scripts/qa.sh found for Rust project.',
    ),

  getTypeCheck: () =>
    alwaysNamed(
      'compile-time type safety & borrow checking (rustc)',
      'Rust compiler enforces compile-time type safety and borrow checking.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      RUST_MARKERS.tests.isFoundIn(ctx) ||
        ctx.findFiles(TEST_FILE_SCAN_DEPTH, (_rel, name) => name.endsWith('_test.rs')).length > 0,
      'Rust tests/ directory or *_test.rs files detected (tests not executed).',
      'No tests/ directory or *_test.rs files found for Rust project.',
    ),

  getLockfile: (ctx) =>
    lockfileOutcome(
      RUST_MARKERS.lockfile.isFoundIn(ctx),
      'Cargo.lock present for reproducible dependency resolution.',
      'Cargo.lock missing. Binaries and end-user artifacts should commit Cargo.lock.',
    ),
};
