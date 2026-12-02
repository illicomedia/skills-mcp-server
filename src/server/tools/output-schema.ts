/**
 * The output schemas of the tools that answer JSON (MCP 2026-07-28 Tool.outputSchema, any JSON
 * Schema 2020-12). They stay open (no additionalProperties: false), so a client that cached
 * tools/list keeps working after an upgrade adds a field. tests/server/tools/output-schema.test.ts
 * checks every answer against them, and against a closed copy, so every field is declared.
 */

/** A JSON Schema, as plain frozen data. */
type JsonSchema = Readonly<Record<string, unknown>>;

const STRING: JsonSchema = Object.freeze({ type: 'string' });
const BOOLEAN: JsonSchema = Object.freeze({ type: 'boolean' });
const INTEGER: JsonSchema = Object.freeze({ type: 'integer' });
const NULLABLE_STRING: JsonSchema = Object.freeze({ type: ['string', 'null'] });
const STRINGS: JsonSchema = Object.freeze({ type: 'array', items: STRING });

/** A string that is one of `values`. */
function oneOf(...values: string[]): JsonSchema {
  return Object.freeze({ type: 'string', enum: Object.freeze(values) });
}

/** An object that always has `required`, and may have `optional`. */
function objectOf(
  required: Readonly<Record<string, JsonSchema>>,
  optional: Readonly<Record<string, JsonSchema>> = {},
): JsonSchema {
  return Object.freeze({
    type: 'object',
    properties: Object.freeze({ ...required, ...optional }),
    required: Object.freeze(Object.keys(required)),
  });
}

/** The license tiers as the tools write them. */
const TIER = oneOf('FREE', 'PRO', 'ENTERPRISE');

export type { JsonSchema };
export { BOOLEAN, INTEGER, NULLABLE_STRING, objectOf, oneOf, STRING, STRINGS, TIER };
