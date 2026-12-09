/**
 * MCP tool definitions and the subset of JSON Schema properties this server validates.
 */

import type { JsonSchema } from './tools/output-schema.js';

/** A property declaration inside a tool's inputSchema.properties. */
export interface SchemaProperty {
  type?: string;
  items?: { type?: string };
  description?: string;
}

/** MCP ToolAnnotations: hints about a tool's behaviour, untrusted by clients, true here. */
export interface ToolAnnotations {
  readonly readOnlyHint?: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint?: boolean;
}

/** One tool advertised by tools/list and invoked by tools/call. */
export interface McpTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, SchemaProperty>;
    required?: string[];
    additionalProperties: false;
  };
}

/** A tool as a modern client sees it: the same tool, with its title, annotations and output schema. */
export interface ModernTool extends McpTool {
  title: string;
  annotations: ToolAnnotations;
  outputSchema: JsonSchema;
}
