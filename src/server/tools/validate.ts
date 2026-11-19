/**
 * Validates tools/call arguments against a tool's inputSchema.
 */

import type { McpTool, SchemaProperty } from '../tools.types.js';

/** Why a parameter's value does not have its declared type, or null (an absent value is fine). */
function paramTypeError(key: string, prop: SchemaProperty, val: unknown): string | null {
  if (val === undefined || val === null) {
    return null;
  }
  if (prop.type === 'boolean' && typeof val !== 'boolean') {
    return `Invalid type for parameter '${key}': expected boolean, received ${typeof val}`;
  }
  if (prop.type === 'string' && typeof val !== 'string') {
    return `Invalid type for parameter '${key}': expected string, received ${typeof val}`;
  }
  if (prop.type === 'array') {
    if (!Array.isArray(val)) {
      return `Invalid type for parameter '${key}': expected array, received ${typeof val}`;
    }
    if (prop.items?.type === 'string' && !val.every((item) => typeof item === 'string')) {
      return `Invalid item in array parameter '${key}': all items must be strings`;
    }
  }
  return null;
}

/** The first parameter whose value does not match its schema type, as a message, or null. */
function validateParamTypes(
  properties: Record<string, SchemaProperty>,
  params: Record<string, unknown>,
): string | null {
  for (const [key, prop] of Object.entries(properties)) {
    const error = paramTypeError(key, prop, params[key]);
    if (error) {
      return error;
    }
  }
  return null;
}

/**
 * Validates tool call parameters against strict schema rules:
 * - Checks that all required parameters are present.
 * - Rejects undeclared properties when additionalProperties is false (RFC / MCP requirement).
 * Returns null if valid, or an error message string if invalid.
 */
function validateToolParams(tool: McpTool, params: Record<string, unknown>): string | null {
  const schema = tool.inputSchema;

  if (schema.required) {
    for (const req of schema.required) {
      if (params[req] === undefined || params[req] === null || params[req] === '') {
        return `Missing required parameter: '${req}'`;
      }
    }
  }

  const allowedKeys = new Set(Object.keys(schema.properties));
  for (const key of Object.keys(params)) {
    if (!allowedKeys.has(key)) {
      return `Unrecognized parameter '${key}' (tool '${tool.name}' does not allow additional properties)`;
    }
  }

  return validateParamTypes(schema.properties, params);
}

export { validateToolParams };
