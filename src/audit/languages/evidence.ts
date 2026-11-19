import type { AuditContext } from '../context.types.js';

/**
 * Shared, stack-agnostic evidence helpers for language rules.
 * Presence-only: no framework detection, no config parsing beyond trivial Makefile targets.
 */

/** How deep to scan for conventional *_test.* source files. */
export const TEST_FILE_SCAN_DEPTH = 4;

/** A Makefile, scripts/qa.sh, justfile, Taskfile, or git hook that can run local QA. */
export function hasDeclaredLocalQa(ctx: AuditContext): boolean {
  return ctx.stack.hasMakefile || ctx.stack.hasLocalQaRunner;
}

/** A Makefile that declares a `test:` target (content check only, target not executed). */
export function hasMakefileTestTarget(ctx: AuditContext): boolean {
  if (!ctx.fileExists('Makefile')) {
    return false;
  }
  return (ctx.readFile('Makefile') ?? '').includes('test:');
}
