/**
 * Shared helpers for tool handlers (path defaults, confirm gating).
 */

import process from 'node:process';
import type { ToolArguments } from '../executor.types.js';

/** Project path from args, or the server's working directory. */
export function projectPathOf(args: ToolArguments): string {
  return (args.project_path as string) || process.cwd();
}

/** True only when the caller passed boolean `confirm: true` (never truthy strings/numbers). */
export function confirmOf(args: ToolArguments): boolean {
  return args.confirm === true;
}
