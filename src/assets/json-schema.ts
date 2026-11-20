/**
 * A JSON Schema (draft 2020-12) validator for exactly the keywords the schemas of this package use
 * (json-schema-keywords.ts). Compiling a schema that holds any other keyword throws, so a schema
 * never claims a rule nothing checks. Pure: no disk access; the data comes from verified-json.ts.
 */

import { KEYWORDS, problemOf, resolveRef } from './json-schema-keywords.js';
import { isObject, type SchemaObject } from './json-schema-values.js';

/** Keywords that describe a schema and check nothing. */
const ANNOTATIONS: ReadonlySet<string> = new Set([
  '$comment',
  '$id',
  '$schema',
  'default',
  'description',
  'examples',
  'title',
]);

/** The schemas nested in `schema`, by the path they sit at. */
function subschemas(schema: SchemaObject, at: string): [string, unknown][] {
  const nested: [string, unknown][] = [];
  for (const keyword of ['properties', '$defs'] as const) {
    const group = schema[keyword];
    if (isObject(group)) {
      for (const [name, sub] of Object.entries(group)) {
        nested.push([`${at}/${keyword}/${name}`, sub]);
      }
    }
  }
  if (schema.items !== undefined) {
    nested.push([`${at}/items`, schema.items]);
  }
  return nested;
}

/** Throws at the first keyword this validator does not implement, or a malformed argument. */
function checkSchema(schema: unknown, at: string, root: SchemaObject): void {
  if (!isObject(schema)) {
    throw new Error(`json schema: ${at} is not a schema object`);
  }
  for (const [keyword, argument] of Object.entries(schema)) {
    const supported = Object.hasOwn(KEYWORDS, keyword) ? KEYWORDS[keyword] : undefined;
    if (supported === undefined && !ANNOTATIONS.has(keyword)) {
      throw new Error(`json schema: unsupported keyword "${keyword}" at ${at}`);
    }
    if (supported !== undefined && !supported.argument(argument)) {
      throw new Error(`json schema: bad argument of "${keyword}" at ${at}`);
    }
  }
  if (typeof schema.$ref === 'string') {
    resolveRef(root, schema.$ref);
  }
  for (const [path, sub] of subschemas(schema, at)) {
    checkSchema(sub, path, root);
  }
}

/** A compiled schema: built only by `compile`, so holding one proves every keyword is checked. */
class JsonSchema {
  readonly #root: SchemaObject;

  private constructor(root: SchemaObject) {
    this.#root = root;
  }

  /** Compiles `schema`; throws on a keyword this validator does not implement or a bad argument. */
  static compile(schema: unknown): JsonSchema {
    checkSchema(schema, '#', isObject(schema) ? schema : {});
    return new JsonSchema(schema as SchemaObject);
  }

  /** The first problem of `value` ("$.path: reason"), or null when it is valid. */
  problem(value: unknown): string | null {
    return problemOf({ schema: this.#root, value, at: '$', root: this.#root });
  }
}

export { JsonSchema };
