/**
 * The JSON Schema keywords json-schema.ts supports, each declared once: how its argument is checked
 * when a schema is compiled, and how it checks a value. Pure: no disk access.
 */

import {
  codePoints,
  compiles,
  hasType,
  isCount,
  isNumber,
  isObject,
  isPrimitive,
  isTypeList,
  jsonText,
  type Keyword,
  LOCAL_REF,
  LOCAL_REF_PREFIX,
  patternOf,
  type SchemaObject,
  typesOf,
  type Visit,
} from './json-schema-values.js';

/** The definition a local `$ref` names; throws when there is none. */
function resolveRef(root: SchemaObject, ref: string): SchemaObject {
  const name = ref.slice(LOCAL_REF_PREFIX.length);
  const defs = isObject(root.$defs) ? root.$defs : {};
  const target = Object.hasOwn(defs, name) ? defs[name] : undefined;
  if (!isObject(target)) {
    throw new Error(`json schema: ${ref} names no definition`);
  }
  return target;
}

/** The first problem of the visited value, or null. */
function problemOf(visit: Visit): string | null {
  for (const [keyword, argument] of Object.entries(visit.schema)) {
    const problem = KEYWORDS[keyword]?.value?.(argument, visit) ?? null;
    if (problem !== null) {
      return problem;
    }
  }
  return null;
}

/** A visit of `value` under `schema`, at `at`, in the same root as `visit`. */
function inner(visit: Visit, schema: unknown, value: unknown, at: string): Visit {
  return { schema: schema as SchemaObject, value, at, root: visit.root };
}

/** The value checks of objects: `required`, `additionalProperties`, `properties`. */
function objectChecks(): Record<string, Keyword> {
  return {
    required: {
      argument: (argument) =>
        Array.isArray(argument) && argument.every((name) => typeof name === 'string'),
      value: (argument, { value, at }) => {
        const missing = isObject(value)
          ? (argument as string[]).find((name) => !Object.hasOwn(value, name))
          : undefined;
        return missing === undefined ? null : `${at}: "${missing}" is required`;
      },
    },
    additionalProperties: {
      argument: (argument) => argument === false,
      value: (_argument, { schema, value, at }) => {
        const known = isObject(schema.properties) ? schema.properties : {};
        const extra = isObject(value)
          ? Object.keys(value).find((name) => !Object.hasOwn(known, name))
          : undefined;
        return extra === undefined ? null : `${at}: "${extra}" is not allowed`;
      },
    },
    properties: {
      argument: isObject,
      value: (argument, visit) => {
        const { value, at } = visit;
        if (!isObject(value)) {
          return null;
        }
        const present = Object.entries(argument as SchemaObject).filter(([name]) =>
          Object.hasOwn(value, name),
        );
        for (const [name, sub] of present) {
          const problem = problemOf(inner(visit, sub, value[name], `${at}.${name}`));
          if (problem !== null) {
            return problem;
          }
        }
        return null;
      },
    },
  };
}

/** The value checks of arrays: `items`, `minItems`, `maxItems`, `uniqueItems`. */
function arrayChecks(): Record<string, Keyword> {
  const sized =
    (holds: (length: number, bound: number) => boolean, says: string) =>
    (argument: unknown, { value, at }: Visit): string | null =>
      !Array.isArray(value) || holds(value.length, argument as number)
        ? null
        : `${at}: ${says} ${argument} items`;
  return {
    items: {
      argument: isObject,
      value: (argument, visit) => {
        const { value, at } = visit;
        const items = Array.isArray(value) ? value : [];
        for (const [index, item] of items.entries()) {
          const problem = problemOf(inner(visit, argument, item, `${at}[${index}]`));
          if (problem !== null) {
            return problem;
          }
        }
        return null;
      },
    },
    minItems: {
      argument: isCount,
      value: sized((length, bound) => length >= bound, 'needs at least'),
    },
    maxItems: {
      argument: isCount,
      value: sized((length, bound) => length <= bound, 'holds at most'),
    },
    uniqueItems: {
      argument: (argument) => argument === true,
      value: (_argument, { value, at }) =>
        !Array.isArray(value) || new Set(value.map(jsonText)).size === value.length
          ? null
          : `${at}: items must be unique`,
    },
  };
}

/** The value checks of strings and numbers. */
function scalarChecks(): Record<string, Keyword> {
  const onString =
    (fails: (text: string, argument: unknown) => boolean, says: (argument: unknown) => string) =>
    (argument: unknown, { value, at }: Visit): string | null =>
      typeof value === 'string' && fails(value, argument) ? `${at}: ${says(argument)}` : null;
  const onNumber =
    (fails: (number: number, bound: number) => boolean, says: string) =>
    (argument: unknown, { value, at }: Visit): string | null =>
      typeof value === 'number' && fails(value, argument as number)
        ? `${at}: ${says} ${argument}`
        : null;
  return {
    pattern: {
      argument: compiles,
      value: onString(
        (text, argument) => !patternOf(argument as string).test(text),
        (argument) => `does not match ${argument}`,
      ),
    },
    minLength: {
      argument: isCount,
      value: onString(
        (text, argument) => codePoints(text) < (argument as number),
        () => 'is too short',
      ),
    },
    maxLength: {
      argument: isCount,
      value: onString(
        (text, argument) => codePoints(text) > (argument as number),
        () => 'is too long',
      ),
    },
    minimum: {
      argument: isNumber,
      value: onNumber((number, bound) => number < bound, 'must be at least'),
    },
    maximum: {
      argument: isNumber,
      value: onNumber((number, bound) => number > bound, 'must be at most'),
    },
  };
}

/** Every supported keyword. Any other one makes compiling a schema throw. */
const KEYWORDS: Readonly<Record<string, Keyword>> = {
  type: {
    argument: isTypeList,
    value: (argument, { value, at }) => {
      const types = typesOf(argument) as string[];
      return types.some((type) => hasType(value, type))
        ? null
        : `${at}: must be ${types.join(' or ')}`;
    },
  },
  enum: {
    argument: (argument) =>
      Array.isArray(argument) && argument.length > 0 && argument.every(isPrimitive),
    value: (argument, { value, at }) =>
      (argument as unknown[]).some((item) => jsonText(item) === jsonText(value))
        ? null
        : `${at}: must be one of ${(argument as unknown[]).map(jsonText).join(', ')}`,
  },
  const: {
    argument: isPrimitive,
    value: (argument, { value, at }) =>
      jsonText(argument) === jsonText(value) ? null : `${at}: must be ${jsonText(argument)}`,
  },
  $ref: {
    argument: (argument) => typeof argument === 'string' && LOCAL_REF.test(argument),
    value: (argument, visit) =>
      problemOf(inner(visit, resolveRef(visit.root, argument as string), visit.value, visit.at)),
  },
  $defs: { argument: isObject },
  ...objectChecks(),
  ...arrayChecks(),
  ...scalarChecks(),
};

export { KEYWORDS, problemOf, resolveRef };
