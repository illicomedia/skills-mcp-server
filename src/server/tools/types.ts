/**
 * Contract for one MCP tool: its advertised definition, how each protocol era sees it, and its
 * run handler.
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
type ToolOutput = string | object;

/** What every tool has: its definition and behaviour, in both eras. */
interface ToolCore {
  definition: McpTool;
  /**
   * For a tool that takes `confirm`: the question a modern client shows the user before the work
   * runs (confirmation.ts), from the checked project folder. Values are JSON-quoted.
   */
  question?: (project: string, args: ToolArguments, catalog: SkillCatalog) => string;
  /** The schema of its answer, for a tool that answers a JSON object (modern tools/list). */
  outputSchema?: JsonSchema;
  /**
   * For a tool with a `question` and an `outputSchema`: its answer when the user refuses, from the
   * checked project folder, following its outputSchema, with `message` saying so. It reads and
   * writes nothing. Without it, the refusal is `message` as text.
   */
  refused?: (project: string, args: ToolArguments, message: string) => object;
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
}

/** A tool of the legacy era only (set_license_key): no modern client is told of it. */
interface LegacyOnlyTool extends ToolCore {
  legacyOnly: true;
}

/** One tool, as the registry holds it. */
type ToolHandler = SharedTool | LegacyOnlyTool;

export type { SharedTool, ToolHandler, ToolOutput };
