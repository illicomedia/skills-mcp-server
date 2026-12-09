import { LICENSE_HOW_TO } from '../../license/license.js';
import { ProvenanceWatermark } from '../../license/watermark.js';
import { PRICING_URL } from '../../links.js';
import { validateSafeProjectPath } from '../../security/path-guard.js';
import { loadSkillFiles } from '../../skills/catalog.js';
import { updateNotice } from '../../skills/integrity.js';
import type { ToolArguments } from '../executor.types.js';
import { READ_ONLY } from './annotations.js';
import { TextWithData } from './answer.js';
import { givenText } from './context.js';
import { BOOLEAN, objectOf, STRING, TIER } from './output-schema.js';
import type { ToolHandler } from './types.js';

/**
 * The rules of a skill the license opens (`available`, with `rules` and the version read), or why
 * it is closed (`currentTier`, `message`).
 */
const outputSchema = objectOf(
  { skillId: STRING, available: BOOLEAN },
  {
    rules: STRING,
    version: STRING,
    latestVersion: STRING,
    updateNotice: STRING,
    currentTier: TIER,
    message: STRING,
  },
);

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

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): TextWithData {
  const skillId = args.skill_id as string;
  if (!catalog.has(skillId)) {
    throw new Error(
      `Unknown skill '${skillId}'. Use 'list_skills' to view all available skills in the catalog.`,
    );
  }
  const skill = catalog.availableTo(license.tier).find((s) => s.id === skillId);

  if (!skill) {
    const currentTier = license.tier.toUpperCase();
    const text = `# Access Restricted: ${skillId}\nThis skill is a commercial package requiring an active Pro or Enterprise license.\nCurrent tier: **${currentTier}**\n\n${license.message}\n\nTo unlock this skill, provide ${LICENSE_HOW_TO}.\nPurchase or manage licenses: ${PRICING_URL}`;
    return new TextWithData(text, {
      skillId,
      available: false,
      currentTier,
      message: license.message,
    });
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
  const data = {
    skillId,
    available: true,
    rules,
    version: files.version,
    latestVersion: files.latest,
  };
  return notice === null
    ? new TextWithData(rules, data)
    : new TextWithData(`${rules}\n\n${notice}`, { ...data, updateNotice: notice });
}

/** The answer of a call that failed (an unknown skill, no copy to read): no rules, and why. */
function failure(args: ToolArguments, message: string) {
  return { skillId: givenText(args, 'skill_id'), available: false, message };
}

const getSkillRules: ToolHandler = {
  definition,
  title: "Read a skill's rules",
  annotations: READ_ONLY,
  outputSchema,
  failure,
  run,
};

export { getSkillRules };
