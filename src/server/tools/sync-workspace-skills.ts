import type { SkillCatalog } from '../../skills/skill-catalog.js';
import { syncWorkspaceSkills as syncSkills } from '../../skills/sync.js';
import type { ToolArguments } from '../executor.types.js';
import { OVERWRITES } from './annotations.js';
import { TextWithData } from './answer.js';
import {
  confirmOf,
  givenText,
  projectPathOf,
  quoted,
  quotedList,
  requireKnownSkills,
  skillsDir,
} from './context.js';
import { BOOLEAN, objectOf, STRING, STRINGS, TIER } from './output-schema.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'sync_workspace_skills',
  description:
    'Auto-detects project stack and provisions matching QA skills and licenses into .agents/skills/. Requires user agreement: set confirm: true to write files; when false (default), returns a dry-run preview.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      project_path: {
        type: 'string',
        description: 'Target project root directory (defaults to current working directory)',
      },
      skills: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Optional list of skill IDs to install. If omitted, auto-detects from project stack.',
      },
      license_key: {
        type: 'string',
        description:
          'Optional signed license file (path or JSON content) to use for this session before syncing',
      },
      confirm: {
        type: 'boolean',
        description:
          'Explicit user confirmation to write files to disk. When false (default), returns a dry-run preview without modifying the filesystem.',
      },
    },
    additionalProperties: false as const,
  },
};

/** A skill that could not be installed, and why. */
const FAILED = objectOf({ skillId: STRING, message: STRING });

/**
 * What a sync did (or, in a preview, would do): the skills detected, installed, left out for the
 * license, and failed, by id; `message` is the summary a person reads.
 */
const outputSchema = objectOf(
  {
    projectPath: STRING,
    detectedSkills: STRINGS,
    installed: STRINGS,
    skippedUnauthorized: STRINGS,
    failed: Object.freeze({ type: 'array', items: FAILED }),
    previewOnly: BOOLEAN,
    message: STRING,
  },
  { activeTier: TIER },
);

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): TextWithData {
  const confirm = confirmOf(args);
  const result = syncSkills(projectPathOf(args), args.skills as string[] | undefined, license, {
    confirm,
    catalog,
  });
  const ids = (results: readonly { skillId: string }[]): string[] => results.map((r) => r.skillId);
  return new TextWithData(result.summaryMessage, {
    projectPath: result.projectPath,
    activeTier: result.activeTier.toUpperCase(),
    detectedSkills: result.detectedSkills,
    installed: ids(result.installed),
    skippedUnauthorized: ids(result.skippedUnauthorized),
    failed: result.failed.map(({ skillId, message }) => ({ skillId, message })),
    previewOnly: !confirm,
    message: result.summaryMessage,
  });
}

/** The answer of a call that failed or was refused: nothing installed, and why. */
function failure(args: ToolArguments, message: string) {
  return {
    projectPath: givenText(args, 'project_path'),
    detectedSkills: [],
    installed: [],
    skippedUnauthorized: [],
    failed: [],
    previewOnly: true,
    message,
  };
}

/** What the user is asked before the skills are written (modern clients that can show a form). */
function question(project: string, args: ToolArguments, catalog: SkillCatalog): string {
  const skills = Array.isArray(args.skills) ? args.skills : [];
  requireKnownSkills(skills, catalog);
  const which = quotedList(skills, 'the skills detected for this project');
  return `Allow "sync_workspace_skills" to install ${which} into ${quoted(skillsDir(project))}? It writes their SKILL.md and LICENSE, replacing existing copies.`;
}

const syncWorkspaceSkills: ToolHandler = {
  question,
  outputSchema,
  failure,
  definition,
  title: 'Install the skills a project needs',
  annotations: OVERWRITES,
  run,
};

export { syncWorkspaceSkills };
