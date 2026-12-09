import path from 'node:path';
import { ARCHIVE_DIR } from '../../skills/paths.js';
import { pruneSkills as pruneProjectSkills } from '../../skills/prune.js';
import type { ToolArguments } from '../executor.types.js';
import { OVERWRITES } from './annotations.js';
import { TextWithData } from './answer.js';
import { confirmOf, givenText, projectPathOf, quoted, quotedList, skillsDir } from './context.js';
import { BOOLEAN, objectOf, STRING, STRINGS } from './output-schema.js';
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

/**
 * What a prune did (or, in a preview, would do): the skills detected, archived and kept, by id;
 * `message` is the summary a person reads. `success: false` is a failed call.
 */
const outputSchema = objectOf({
  projectPath: STRING,
  success: BOOLEAN,
  previewOnly: BOOLEAN,
  requiresConfirmation: BOOLEAN,
  detectedSkills: STRINGS,
  archivedSkills: STRINGS,
  retainedSkills: STRINGS,
  archiveDirectory: STRING,
  message: STRING,
});

function run({ args, catalog }: Parameters<ToolHandler['run']>[0]): TextWithData {
  const { summaryMessage, ...result } = pruneProjectSkills(projectPathOf(args), {
    confirm: confirmOf(args),
    keepSkills: args.keep_skills as string[] | undefined,
    catalog,
  });
  return new TextWithData(summaryMessage, { ...result, message: summaryMessage });
}

/** The answer of a call that failed or was refused: nothing archived, and why. */
function failure(args: ToolArguments, message: string) {
  const projectPath = givenText(args, 'project_path');
  return {
    projectPath,
    success: false,
    previewOnly: true,
    requiresConfirmation: false,
    detectedSkills: [],
    archivedSkills: [],
    retainedSkills: [],
    archiveDirectory: path.join(projectPath, ...ARCHIVE_DIR),
    message,
  };
}

/** What the user is asked before skill folders are moved (modern clients that can show a form). */
function question(project: string, args: ToolArguments): string {
  const archive = path.join(project, ...ARCHIVE_DIR);
  const kept = quotedList(args.keep_skills, 'the skills detected for this project');
  return `Allow "prune_skills" to move skill folders not needed by this project from ${quoted(skillsDir(project))} to ${quoted(archive)}? Kept: ${kept}.`;
}

const pruneSkills: ToolHandler = {
  question,
  outputSchema,
  failure,
  definition,
  title: 'Archive unneeded skills',
  annotations: OVERWRITES,
  run,
};

export { pruneSkills };
