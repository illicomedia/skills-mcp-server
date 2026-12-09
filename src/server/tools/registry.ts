/** The tool registry: every MCP tool, its definition and its handler, from one list. */

import type { McpTool, ModernTool } from '../tools.types.js';
import { getSkillRules } from './get-skill-rules.js';
import { getVersion } from './get-version.js';
import { installSkill } from './install-skill.js';
import { listSkills } from './list-skills.js';
import { pruneSkills } from './prune-skills.js';
import { quickCheck } from './quick-check.js';
import { setLicenseKey } from './set-license-key.js';
import { syncWorkspaceSkills } from './sync-workspace-skills.js';
import type { SharedTool, ToolHandler } from './types.js';
import { verifyLicense } from './verify-license.js';

/** Every tool, in tools/list order. */
const TOOLS: readonly ToolHandler[] = [
  listSkills,
  getSkillRules,
  installSkill,
  syncWorkspaceSkills,
  pruneSkills,
  setLicenseKey,
  verifyLicense,
  quickCheck,
  getVersion,
];

/** The tools by name: a Map, so no inherited name (`constructor`, `__proto__`) is ever a tool. */
const BY_NAME: ReadonlyMap<string, ToolHandler> = new Map(
  TOOLS.map((tool) => [tool.definition.name, tool]),
);

/** What tools/list advertises to a legacy client. */
const MCP_TOOLS: readonly McpTool[] = Object.freeze(TOOLS.map((tool) => tool.definition));

/** The tools of both eras: every tool but the legacy-only ones. */
const SHARED_TOOLS: readonly SharedTool[] = TOOLS.filter(
  (tool): tool is SharedTool => tool.legacyOnly !== true,
);

/** What tools/list advertises to a modern client: each tool with its title, annotations and output schema. */
const MODERN_TOOLS: readonly ModernTool[] = Object.freeze(
  SHARED_TOOLS.map(({ definition, title, annotations, outputSchema }) =>
    Object.freeze({
      ...definition,
      title,
      annotations,
      outputSchema,
    }),
  ),
);

/** The shared tools by name: what a modern request can reach. */
const SHARED_BY_NAME: ReadonlyMap<string, SharedTool> = new Map(
  SHARED_TOOLS.map((tool) => [tool.definition.name, tool]),
);

/** The tool `name` names in an era, or undefined: a modern request reaches no legacy-only tool. */
function findTool(name: string): ToolHandler | undefined;
function findTool(name: string, modern: true): SharedTool | undefined;
function findTool(name: string, modern = false): ToolHandler | undefined {
  return (modern ? SHARED_BY_NAME : BY_NAME).get(name);
}

export { findTool, MCP_TOOLS, MODERN_TOOLS };
