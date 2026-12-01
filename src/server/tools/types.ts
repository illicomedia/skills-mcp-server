/**
 * Contract for one MCP tool: its advertised definition and its run handler.
 */

import type { LicenseValidationResult } from '../../license/license.types.js';
import type { SkillCatalog } from '../../skills/skill-catalog.js';
import type { ToolArguments } from '../executor.types.js';
import type { McpTool, ToolAnnotations } from '../tools.types.js';
import type { JsonSchema } from './output-schema.js';

/** Shared inputs after the executor resolves the session license. */
interface ToolRunContext {
  args: ToolArguments;
  license: LicenseValidationResult;
  providedKey: string;
  sessionUpdated: boolean;
  /** The skill catalog of the session. */
  catalog: SkillCatalog;
}

/** What a tool answers: text, or a JSON object. */
export type ToolOutput = string | object;

/** One tool: schema for tools/list, how modern clients present it, behavior for tools/call. */
export interface ToolHandler {
  definition: McpTool;
  /** A short human title (modern tools/list). */
  title: string;
  /** Its behaviour hints (modern tools/list): see annotations.ts. */
  annotations: ToolAnnotations;
  /**
   * For a tool that takes `confirm`: the question a modern client shows the user before the work
   * runs (confirmation.ts), from the checked project folder. Values are JSON-quoted.
   */
  question?: (project: string, args: ToolArguments, catalog: SkillCatalog) => string;
  /** The schema of its answer, for a tool that answers a JSON object (modern tools/list). */
  outputSchema?: JsonSchema;
  /** Its answer: text, or a JSON object (sent as text, and as structured content to a modern client). */
  run: (ctx: ToolRunContext) => ToolOutput;
}
