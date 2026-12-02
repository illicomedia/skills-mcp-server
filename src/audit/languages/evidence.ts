import type { AuditContext } from '../context.types.js';
import { declaresTarget, makefileTargets } from './makefile/targets.js';

/**
 * Shared, stack-agnostic evidence helpers for language rules.
 * Presence-only: no framework detection, and the Makefile only for its target names.
 */

/** How deep to scan for conventional *_test.* source files. */
export const TEST_FILE_SCAN_DEPTH = 4;

/** A Makefile, scripts/qa.sh, justfile, Taskfile, or git hook that can run local QA. */
export function hasDeclaredLocalQa(ctx: AuditContext): boolean {
  return ctx.stack.hasMakefile || ctx.stack.hasLocalQaRunner;
}

/** A Makefile target named test or test-something (declared only, never run). */
export function hasMakefileTestTarget(ctx: AuditContext): boolean {
  return declaresTarget(ctx.parsed('Makefile', makefileTargets), ['test']);
}
