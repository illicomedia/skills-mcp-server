import path from 'node:path';
import { installSkill as installSkillIntoProject } from '../../skills/installer.js';
import type { SkillCatalog } from '../../skills/skill-catalog.js';
import type { ToolArguments } from '../executor.types.js';
import { OVERWRITES } from './annotations.js';
import {
  confirmOf,
  givenText,
  projectPathOf,
  quoted,
  requireKnownSkills,
  skillsDir,
} from './context.js';
import { BOOLEAN, objectOf, oneOf, STRING, STRINGS } from './output-schema.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'install_skill',
  description:
    'Install a Fredo QA skill into .agents/skills/<skill_id>/ with SKILL.md and LICENSE, copying SKILL.md from a skill source already present in the project (skills/<id>/ or .agents/skills/<id>/); fails if none exists. Requires user agreement: set confirm: true to write files to disk; when false (default), returns a safe preview without modifying the filesystem.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      skill_id: {
        type: 'string',
        description: 'The unique skill ID to install',
      },
      project_path: {
        type: 'string',
        description: 'Target project root directory (defaults to current working directory)',
      },
      license_key: {
        type: 'string',
        description:
          'Optional signed license file (path or JSON content) to use for this session before installing',
      },
      confirm: {
        type: 'boolean',
        description:
          'Explicit user confirmation to write files to disk. When false (default), returns a preview of files to be created without modifying the filesystem.',
      },
    },
    required: ['skill_id'],
    additionalProperties: false as const,
  },
};

const SKILL_TIER = oneOf('free', 'pro', 'enterprise');

/** The answer of every install, preview, refusal and failure included (InstallSkillResult). */
const outputSchema = objectOf(
  { success: BOOLEAN, skillId: STRING, installedFiles: STRINGS, message: STRING },
  {
    skillName: STRING,
    tier: SKILL_TIER,
    targetDirectory: STRING,
    requiresAuth: BOOLEAN,
    requiredTier: SKILL_TIER,
    promptRecommendation: STRING,
    previewOnly: BOOLEAN,
    requiresConfirmation: BOOLEAN,
  },
);

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]) {
  return installSkillIntoProject(args.skill_id as string, projectPathOf(args), license, {
    confirm: confirmOf(args),
    catalog,
  });
}

/** What the user is asked before the skill is written (modern clients that can show a form). */
function question(project: string, args: ToolArguments, catalog: SkillCatalog): string {
  requireKnownSkills([args.skill_id], catalog);
  const target = path.join(skillsDir(project), String(args.skill_id));
  return `Allow "install_skill" to install the skill ${quoted(args.skill_id)} into ${quoted(target)}? It writes SKILL.md and LICENSE there, replacing an existing copy.`;
}

/** The answer of a call that failed or was refused: a failed install, nothing written. */
function failure(args: ToolArguments, message: string) {
  return { success: false, skillId: givenText(args, 'skill_id'), installedFiles: [], message };
}

const installSkill: ToolHandler = {
  question,
  failure,
  definition,
  title: 'Install a skill',
  annotations: OVERWRITES,
  outputSchema,
  run,
};

export { installSkill };
