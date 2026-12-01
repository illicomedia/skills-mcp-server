/** The tool registry: every MCP tool, its definition and its handler, from one list. */

import type { McpTool } from '../tools.types.js';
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

/** What tools/list advertises. */
const MCP_TOOLS: readonly McpTool[] = Object.freeze(TOOLS.map((tool) => tool.definition));

/** The tool `name` names, or undefined: only a string can name one. */
function findTool(name: unknown): ToolHandler | undefined {
  return typeof name === 'string' ? BY_NAME.get(name) : undefined;
}

export { findTool, MCP_TOOLS };
