/**
 * Shared helpers for tool handlers: the project folder, the `confirm` argument, arguments as given
 * (for failure answers), and the parts of
 * the questions a modern client shows the user before a write (confirmation.ts).
 */

import path from 'node:path';
import process from 'node:process';
import { SKILLS_DIR } from '../../skills/paths.js';
import type { SkillCatalog } from '../../skills/skill-catalog.js';
import type { ToolArguments } from '../executor.types.js';

/** How many names a question lists before it counts the rest. */
const MAX_LISTED = 20;

/** Project path from args, or the server's working directory. */
export function projectPathOf(args: ToolArguments): string {
  return (args.project_path as string) || process.cwd();
}

/**
 * An argument as given, for a failure answer: its text when it is one, '' otherwise. The call may
 * have failed on that very argument, so it is neither checked nor resolved.
 */
export function givenText(args: ToolArguments, name: string): string {
  const value = args[name];
  return typeof value === 'string' ? value : '';
}

/** True only when the caller passed boolean `confirm: true` (never truthy strings/numbers). */
export function confirmOf(args: ToolArguments): boolean {
  return args.confirm === true;
}

/** A value as JSON text: a crafted name shows its escapes instead of forging the question. */
export function quoted(value: unknown): string {
  return JSON.stringify(value);
}

/** `values` as quoted names (the first MAX_LISTED, then a count), or `fallback` when empty. */
export function quotedList(values: unknown, fallback: string): string {
  if (!Array.isArray(values) || values.length === 0) {
    return fallback;
  }
  const shown = values.slice(0, MAX_LISTED).map(quoted).join(', ');
  return values.length > MAX_LISTED ? `${shown} and ${values.length - MAX_LISTED} more` : shown;
}

/** Where the skills of `project` are installed. */
export function skillsDir(project: string): string {
  return path.join(project, ...SKILLS_DIR);
}

/**
 * Throws unless every id is a skill of `catalog`, so the user is never asked about a target the
 * tool would refuse: a crafted id like "../../.ssh" would otherwise show an alarming false path.
 */
export function requireKnownSkills(ids: readonly unknown[], catalog: SkillCatalog): void {
  const unknown = ids.find((id) => typeof id !== 'string' || !catalog.has(id));
  if (unknown !== undefined) {
    throw new Error(
      `Unknown skill ${quoted(unknown)}: nothing was asked and nothing was changed. Use 'list_skills' to see the catalog.`,
    );
  }
}
