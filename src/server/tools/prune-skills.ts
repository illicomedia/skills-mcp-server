import path from 'node:path';
import { ARCHIVE_DIR } from '../../skills/paths.js';
import { pruneSkills as pruneProjectSkills } from '../../skills/prune.js';
import { quoted, quotedList, skillsDir } from '../confirmation.js';
import type { ToolArguments } from '../executor.types.js';
import { OVERWRITES } from './annotations.js';
import { confirmOf, projectPathOf } from './context.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'prune_skills',
  description:
    'Safely prunes unneeded QA skills from .agents/skills/ by archiving them to .agents/.archive/ based on detected project tech stacks. Non-destructive: files are moved rather than permanently deleted, keeping them fully recoverable while removing noise from the AI agent context. Requires user agreement: set confirm: true to archive skills; when false (default), returns a safe preview listing candidate skills without moving files.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      project_path: {
        type: 'string',
        description: 'Target project root directory (defaults to current working directory)',
      },
      keep_skills: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Optional list of skill IDs to keep active even if not auto-detected from project files',
      },
      confirm: {
        type: 'boolean',
        description:
          'Explicit user confirmation to archive unneeded skill directories to .agents/.archive/. When false (default), returns a preview without moving files.',
      },
    },
    additionalProperties: false as const,
  },
};

function run({ args, catalog }: Parameters<ToolHandler['run']>[0]): string {
  return pruneProjectSkills(projectPathOf(args), {
    confirm: confirmOf(args),
    keepSkills: args.keep_skills as string[] | undefined,
    catalog,
  }).summaryMessage;
}

/** What the user is asked before skill folders are moved (modern clients that can show a form). */
function question(project: string, args: ToolArguments): string {
  const archive = path.join(project, ...ARCHIVE_DIR);
  const kept = quotedList(args.keep_skills, 'the skills detected for this project');
  return `Allow "prune_skills" to move skill folders not needed by this project from ${quoted(skillsDir(project))} to ${quoted(archive)}? Kept: ${kept}.`;
}

const pruneSkills: ToolHandler = {
  question,
  definition,
  title: 'Archive unneeded skills',
  annotations: OVERWRITES,
  run,
};

export { pruneSkills };
