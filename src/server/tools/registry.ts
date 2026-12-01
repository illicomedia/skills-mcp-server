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
import type { ToolHandler } from './types.js';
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

/**
 * Tools of the legacy era only: set_license_key sets a session license, and a modern request
 * keeps no session (it passes `license_key` with the call instead).
 */
const LEGACY_ONLY: ReadonlySet<string> = new Set(['set_license_key']);

/** What tools/list advertises to a legacy client. */
const MCP_TOOLS: readonly McpTool[] = Object.freeze(TOOLS.map((tool) => tool.definition));

/** What tools/list advertises to a modern client: each tool with its title, annotations and output schema. */
const MODERN_TOOLS: readonly ModernTool[] = Object.freeze(
  TOOLS.filter((tool) => !LEGACY_ONLY.has(tool.definition.name)).map(
    ({ definition, title, annotations, outputSchema }) =>
      Object.freeze({
        ...definition,
        title,
        annotations,
        ...(outputSchema === undefined ? {} : { outputSchema }),
      }),
  ),
);

/**
 * The tool `name` names, or undefined: only a string can name one, and a modern request only a
 * tool of its era.
 */
function findTool(name: unknown, modern = false): ToolHandler | undefined {
  if (typeof name !== 'string' || (modern && LEGACY_ONLY.has(name))) {
    return undefined;
  }
  return BY_NAME.get(name);
}

export { findTool, MCP_TOOLS, MODERN_TOOLS };
