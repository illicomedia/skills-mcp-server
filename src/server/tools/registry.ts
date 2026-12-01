/**
 * Tool registry: every MCP tool's definition and run handler, derived from one list.
 */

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

/** All handlers in tools/list order. */
const HANDLER_LIST: readonly ToolHandler[] = Object.freeze([
  listSkills,
  getSkillRules,
  installSkill,
  syncWorkspaceSkills,
  pruneSkills,
  setLicenseKey,
  verifyLicense,
  quickCheck,
  getVersion,
]);

/** Lookup by tool name (same names as definition.name). */
const HANDLERS: Readonly<Record<string, ToolHandler>> = Object.freeze(
  Object.fromEntries(HANDLER_LIST.map((handler) => [handler.definition.name, handler])),
);

/** Catalog advertised by tools/list (derived from handlers — no separate schema list). */
const MCP_TOOLS: McpTool[] = HANDLER_LIST.map((handler) => handler.definition);

function findToolDefinition(name: string): McpTool | undefined {
  return HANDLERS[name]?.definition;
}

function findToolHandler(name: string): ToolHandler | undefined {
  return HANDLERS[name];
}

export { findToolDefinition, findToolHandler, HANDLER_LIST, HANDLERS, MCP_TOOLS };
