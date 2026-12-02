import { LICENSE_HOW_TO } from '../../license/license.js';
import { ProvenanceWatermark } from '../../license/watermark.js';
import { PRICING_URL } from '../../links.js';
import { validateSafeProjectPath } from '../../security/path-guard.js';
import { loadSkillFiles } from '../../skills/catalog.js';
import { updateNotice } from '../../skills/integrity.js';
import { READ_ONLY } from './annotations.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'get_skill_rules',
  description:
    'Return the SKILL.md of a Fredo QA skill installed in the project (skills/<id>/ or .agents/skills/<id>/ under project_path, or under the working directory of the server when omitted). This server ships no skill files: if the skill is not installed, the call fails with installation instructions; do not invent rules for it.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      skill_id: {
        type: 'string',
        description: 'The unique skill ID (e.g. qa-core, dev-flow, qa-security, qa-java)',
      },
      project_path: {
        type: 'string',
        description:
          'Project root directory holding the installed skill (defaults to the working directory of the server)',
      },
    },
    required: ['skill_id'],
    additionalProperties: false as const,
  },
};

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): string {
  const skillId = args.skill_id as string;
  if (!catalog.has(skillId)) {
    throw new Error(
      `Unknown skill '${skillId}'. Use 'list_skills' to view all available skills in the catalog.`,
    );
  }
  const skill = catalog.availableTo(license.tier).find((s) => s.id === skillId);

  if (!skill) {
    return `# Access Restricted: ${skillId}\nThis skill is a commercial package requiring an active Pro or Enterprise license.\nCurrent tier: **${license.tier.toUpperCase()}**\n\n${license.message}\n\nTo unlock this skill, provide ${LICENSE_HOW_TO}.\nPurchase or manage licenses: ${PRICING_URL}`;
  }

  const files = loadSkillFiles(
    skillId,
    args.project_path
      ? validateSafeProjectPath(args.project_path as string, 'get_skill_rules')
      : undefined,
    catalog,
  );
  const rules = ProvenanceWatermark.forLicense(license, skillId).applyTo(files.skill);
  const notice = updateNotice(skillId, files);
  return notice === null ? rules : `${rules}\n\n${notice}`;
}

const getSkillRules: ToolHandler = {
  definition,
  title: "Read a skill's rules",
  annotations: READ_ONLY,
  run,
};

export { getSkillRules };
