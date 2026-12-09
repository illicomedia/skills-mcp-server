import { PROJECT_LICENSE_FILE } from '../../license/license.js';
import { PRICING_URL } from '../../links.js';
import type { ToolArguments } from '../executor.types.js';
import { READ_ONLY } from './annotations.js';
import { TextWithData } from './answer.js';
import { BOOLEAN, INTEGER, objectOf, oneOf, STRING, TIER } from './output-schema.js';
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

/** One listed skill: what it is, and whether the current license opens it. */
const SKILL = objectOf({
  id: STRING,
  name: STRING,
  description: STRING,
  tier: oneOf('free', 'pro', 'enterprise'),
  category: STRING,
  available: BOOLEAN,
});

/** The catalog as listed: the plan, the counts, every listed skill, and why some are closed. */
const outputSchema = objectOf(
  {
    tier: TIER,
    accessibleCount: INTEGER,
    listedCount: INTEGER,
    skills: Object.freeze({ type: 'array', items: SKILL }),
  },
  { category: STRING, message: STRING },
);

function run({ args, license, catalog }: Parameters<ToolHandler['run']>[0]): TextWithData {
  const accessibleIds = new Set(catalog.availableTo(license.tier).map((s) => s.id));
  const categoryFilter = args.category as string | undefined;
  const listed = categoryFilter
    ? catalog.all.filter((s) => s.category === categoryFilter)
    : catalog.all;
  const accessibleCount = listed.filter((s) => accessibleIds.has(s.id)).length;

  const advisory =
    accessibleCount < listed.length
      ? `\n> [!NOTE] ${license.message}\n> Skills marked "Requires" need a signed Pro or Enterprise license file (${PROJECT_LICENSE_FILE}). Plans: ${PRICING_URL}\n`
      : '';

  const cell = (value: string): string => value.replace(/\|/gu, '\\|').replace(/\s+/gu, ' ');
  const rows = listed.map((s) => {
    const access = accessibleIds.has(s.id)
      ? 'Available'
      : `Requires ${s.tier === 'enterprise' ? 'Enterprise' : 'Pro'} license`;
    return `| \`${s.id}\` | ${s.tier.toUpperCase()} | ${access} | ${s.category} | ${cell(s.name)}: ${cell(s.description)} |`;
  });
  const table = [
    '| Skill | Tier | Access | Category | Description |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');

  const text = `# Fredo QA Skills catalog (${accessibleCount} accessible under ${license.tier.toUpperCase()} plan, ${listed.length} listed)\n${advisory}\n${table}`;
  return new TextWithData(text, {
    tier: license.tier.toUpperCase(),
    accessibleCount,
    listedCount: listed.length,
    ...(categoryFilter === undefined ? {} : { category: categoryFilter }),
    ...(advisory === '' ? {} : { message: license.message }),
    skills: listed.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      tier: s.tier,
      category: s.category,
      available: accessibleIds.has(s.id),
    })),
  });
}

/** The answer of a call that failed: nothing listed, and why. */
function failure(_args: ToolArguments, message: string) {
  return { tier: 'FREE', accessibleCount: 0, listedCount: 0, skills: [], message };
}

const listSkills: ToolHandler = {
  definition,
  title: 'List QA skills',
  annotations: READ_ONLY,
  outputSchema,
  failure,
  run,
};

export { listSkills };
