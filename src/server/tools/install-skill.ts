import { installSkill as installSkillIntoProject } from '../../skills/installer.js';
import { OVERWRITES } from './annotations.js';
import { confirmOf, projectPathOf } from './context.js';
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

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): string {
  return JSON.stringify(
    installSkillIntoProject(args.skill_id as string, projectPathOf(args), license, {
      confirm: confirmOf(args),
      catalog,
    }),
    null,
    2,
  );
}

const installSkill: ToolHandler = {
  definition,
  title: 'Install a skill',
  annotations: OVERWRITES,
  run,
};

export { installSkill };
