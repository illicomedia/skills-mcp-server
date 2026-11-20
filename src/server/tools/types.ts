/**
 * Contract for one MCP tool: its advertised definition and its run handler.
 */

import type { LicenseValidationResult } from '../../license/license.types.js';
import type { SkillCatalog } from '../../skills/skill-catalog.js';
import type { ToolArguments } from '../executor.types.js';
import type { McpTool } from '../tools.types.js';

/** Shared inputs after the executor resolves the session license. */
interface ToolRunContext {
  args: ToolArguments;
  license: LicenseValidationResult;
  providedKey: string;
  sessionUpdated: boolean;
  /** The skill catalog of the session. */
  catalog: SkillCatalog;
}

/** One tool: schema for tools/list, behavior for tools/call. */
export interface ToolHandler {
  definition: McpTool;
  run: (ctx: ToolRunContext) => string;
}
