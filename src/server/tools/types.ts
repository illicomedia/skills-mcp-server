/**
 * Contract for one MCP tool: its advertised definition, how each protocol era sees it, and its
 * run handler.
 */

import type { LicenseValidationResult } from '../../license/license.types.js';
import type { SkillCatalog } from '../../skills/skill-catalog.js';
import type { ToolArguments } from '../executor.types.js';
import type { McpTool, ToolAnnotations } from '../tools.types.js';
import type { TextWithData } from './answer.js';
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

/** What a tool answers: text, a JSON object (sent as its own text too), or both forms. */
type ToolOutput = string | object | TextWithData;

/** What every tool has: its definition and behaviour, in both eras. */
interface ToolCore {
  definition: McpTool;
  /**
   * For a tool that takes `confirm`: the question a modern client shows the user before the work
   * runs (confirmation.ts), from the checked project folder. Values are JSON-quoted.
   */
  question?: (project: string, args: ToolArguments, catalog: SkillCatalog) => string;
  /** It reads the license it is given and never makes it the session license (verify_license). */
  inspectsLicense?: true;
  /** Its answer: text, or a JSON object (sent as text, and as structured content to a modern client). */
  run: (ctx: ToolRunContext) => ToolOutput;
}

/** A tool of both eras: a modern client also sees its title and annotations. */
interface SharedTool extends ToolCore {
  legacyOnly?: undefined;
  /** A short human title (modern tools/list). */
  title: string;
  /** Its behaviour hints (modern tools/list): see annotations.ts. */
  annotations: ToolAnnotations;
  /** The schema of its answer's data (modern tools/list): every answer's structuredContent follows it. */
  outputSchema: JsonSchema;
  /**
   * Its answer when the call ends without a normal answer (the user refused, the arguments are
   * invalid, or the work threw), following its outputSchema, with `message` saying why. It reads
   * and writes nothing, and trusts no argument: they may be the invalid ones. A modern client gets
   * it as structuredContent, so a code-mode script reads the failure instead of an empty result.
   */
  failure: (args: ToolArguments, message: string) => object;
}

/** A tool of the legacy era only (set_license_key): no modern client is told of it. */
interface LegacyOnlyTool extends ToolCore {
  legacyOnly: true;
}

/** One tool, as the registry holds it. */
type ToolHandler = SharedTool | LegacyOnlyTool;

export type { SharedTool, ToolHandler, ToolOutput };
