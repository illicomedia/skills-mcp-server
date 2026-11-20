/**
 * Pure helpers of the JSON Schema validator: the types it works on, JSON type tests, compiled
 * patterns, and how values are compared and measured. No disk access.
 */

type SchemaObject = Readonly<Record<string, unknown>>;

/** One value being checked: where it sits, under which schema of which root schema. */
interface Visit {
  readonly schema: SchemaObject;
  readonly value: unknown;
  readonly at: string;
  readonly root: SchemaObject;
}

/** A supported keyword: its argument check, and its check of a value (none for `$defs`). */
interface Keyword {
  readonly argument: (argument: unknown) => boolean;
  readonly value?: (argument: unknown, visit: Visit) => string | null;
}

const TYPES: ReadonlySet<string> = new Set([
  'array',
  'boolean',
  'integer',
  'null',
  'number',
  'object',
  'string',
]);

/** The only kind of `$ref` supported: a definition of the same schema. */
const LOCAL_REF_PREFIX = '#/$defs/';
const LOCAL_REF = /^#\/\$defs\/[A-Za-z0-9_-]+$/u;

function isObject(value: unknown): value is SchemaObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 0;
}

function isNumber(value: unknown): boolean {
  return typeof value === 'number';
}

function isPrimitive(value: unknown): boolean {
  return value === null || typeof value !== 'object';
}

function hasType(value: unknown, type: string): boolean {
  switch (type) {
    case 'object':
      return isObject(value);
    case 'array':
      return Array.isArray(value);
    case 'integer':
      return Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'null':
      return value === null;
    default:
      return typeof value === type;
  }
}

function typesOf(argument: unknown): unknown[] {
  return Array.isArray(argument) ? argument : [argument];
}

/** Whether a `type` argument is one JSON type name, or a non-empty list of them. */
function isTypeList(argument: unknown): boolean {
  const types = typesOf(argument);
  return types.length > 0 && types.every((type) => typeof type === 'string' && TYPES.has(type));
}

/** Compiled patterns, one per pattern text (Unicode mode, as the schemas are written). */
const PATTERNS = new Map<string, RegExp>();

function patternOf(text: string): RegExp {
  let pattern = PATTERNS.get(text);
  if (pattern === undefined) {
    pattern = new RegExp(text, 'u');
    PATTERNS.set(text, pattern);
  }
  return pattern;
}

function compiles(argument: unknown): boolean {
  if (typeof argument !== 'string') {
    return false;
  }
  try {
    patternOf(argument);
    return true;
  } catch {
    return false;
  }
}

/** The text a value is compared by in `enum`, `const` and `uniqueItems`. */
function jsonText(value: unknown): string {
  return JSON.stringify(value);
}

function codePoints(text: string): number {
  return Array.from(text).length;
}

export type { Keyword, SchemaObject, Visit };
export {
  codePoints,
  compiles,
  hasType,
  isCount,
  isNumber,
  isObject,
  isPrimitive,
  isTypeList,
  jsonText,
  LOCAL_REF,
  LOCAL_REF_PREFIX,
  patternOf,
  typesOf,
};
