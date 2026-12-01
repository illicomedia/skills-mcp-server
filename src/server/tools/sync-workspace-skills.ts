import type { SkillCatalog } from '../../skills/skill-catalog.js';
import { syncWorkspaceSkills as syncSkills } from '../../skills/sync.js';
import { quoted, quotedList, requireKnownSkills, skillsDir } from '../confirmation.js';
import type { ToolArguments } from '../executor.types.js';
import { OVERWRITES } from './annotations.js';
import { confirmOf, projectPathOf } from './context.js';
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

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): string {
  return syncSkills(projectPathOf(args), args.skills as string[] | undefined, license, {
    confirm: confirmOf(args),
    catalog,
  }).summaryMessage;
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
  definition,
  title: 'Install the skills a project needs',
  annotations: OVERWRITES,
  run,
};

export { syncWorkspaceSkills };
