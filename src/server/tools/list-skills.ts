import { PROJECT_LICENSE_FILE } from '../../license/license.js';
import { PRICING_URL } from '../../links.js';
import { getAvailableSkills } from '../../skills/catalog.js';
import { SKILL_CATALOG } from '../../skills/skill-catalog.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'list_skills',
  description:
    'List all Fredo QA Skills available under the current license tier (Free, Pro, Enterprise), with rule summaries and categories.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      category: {
        type: 'string',
        description: 'Optional category filter: core, language, quality, compliance, enterprise',
      },
    },
    additionalProperties: false as const,
  },
};

function run({ args, license }: Parameters<ToolHandler['run']>[0]): string {
  const accessibleIds = new Set(getAvailableSkills(license.tier).map((s) => s.id));
  const categoryFilter = args.category as string | undefined;
  const listed = categoryFilter
    ? SKILL_CATALOG.all.filter((s) => s.category === categoryFilter)
    : SKILL_CATALOG.all;
  const accessibleCount = listed.filter((s) => accessibleIds.has(s.id)).length;

  const advisory =
    accessibleCount < listed.length
      ? `\n> [!NOTE] ${license.message}\n> Skills marked 🔒 require a signed Pro or Enterprise license file (${PROJECT_LICENSE_FILE}). Plans: ${PRICING_URL}\n`
      : '';

  const cell = (value: string): string => value.replace(/\|/gu, '\\|').replace(/\s+/gu, ' ');
  const rows = listed.map((s) => {
    const access = accessibleIds.has(s.id)
      ? '✅ Available'
      : `🔒 Requires ${s.tier === 'enterprise' ? 'Enterprise' : 'Pro'} license`;
    return `| \`${s.id}\` | ${s.tier.toUpperCase()} | ${access} | ${s.category} | ${cell(s.name)}: ${cell(s.description)} |`;
  });
  const table = [
    '| Skill | Tier | Access | Category | Description |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');

  return `# Fredo QA Skills catalog (${accessibleCount} accessible under ${license.tier.toUpperCase()} plan, ${listed.length} listed)\n${advisory}\n${table}`;
}

const listSkills: ToolHandler = { definition, run };

export { listSkills };
