/**
 * MCP tool definitions and the subset of JSON Schema properties this server validates.
 */

/** A property declaration inside a tool's inputSchema.properties. */
export interface SchemaProperty {
  type?: string;
  items?: { type?: string };
  description?: string;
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
