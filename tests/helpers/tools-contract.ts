/**
 * The tools contract: the input and output schemas of every modern tool, as a client sees them in
 * tools/list. A caller (a client, a code-mode script) writes arguments against the input schemas and
 * reads answers against the output schemas, so within a major version a schema may only change in a
 * way that keeps every caller working. tests/fixtures/tools-contract.json holds the contract of the
 * current major; tests/server/tools/registry-contract.test.ts compares the build against it.
 *
 * The rules cover the keywords the tools use: type, properties, required, enum, items,
 * additionalProperties (description is free text and may change).
 */

type Schema = Readonly<Record<string, unknown>>;

/** One tool of the contract: its schemas, the output one absent for a text answer. */
interface ToolContract {
  readonly inputSchema: Schema;
  readonly outputSchema?: Schema;
}

/** The file: the major it binds, and every tool by name. */
interface ToolsContract {
  readonly major: number;
  readonly tools: Readonly<Record<string, ToolContract>>;
}

/** Which side writes the value a schema describes: the caller (input) or the server (output). */
type Side = 'input' | 'output';

function asSchema(value: unknown): Schema {
  return typeof value === 'object' && value !== null ? (value as Schema) : {};
}

function typesOf(schema: Schema): string[] {
  const { type } = schema;
  return type === undefined ? [] : ([] as string[]).concat(type as string | string[]);
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The values of `a` missing from `b`. */
function missing(a: readonly unknown[], b: readonly unknown[]): unknown[] {
  return a.filter((value) => !b.includes(value));
}

/** A change at `path` of one schema, read from the side that writes the value. */
interface Change {
  readonly before: Schema;
  readonly after: Schema;
  readonly side: Side;
  readonly path: string;
}

/**
 * The schema that admits more values, then the one that admits fewer, if the change is to stay
 * compatible. Output: the caller reads, so what the server may send must not widen. Input: the
 * caller writes, so what it may send must not narrow.
 */
function widerThenNarrower({ before, after, side }: Change): [Schema, Schema] {
  return side === 'output' ? [after, before] : [before, after];
}

function typeBreaks(change: Change): string[] {
  const [wider, narrower] = widerThenNarrower(change).map(typesOf);
  if (narrower.length === 0) {
    return [];
  }
  const extra = wider.length === 0 ? ['any'] : missing(wider, narrower);
  const shown = (schema: Schema): string => typesOf(schema).join('|') || 'any';
  return extra.length === 0
    ? []
    : [`${change.path}: type ${shown(change.before)} became ${shown(change.after)}`];
}

function enumBreaks(change: Change): string[] {
  const [wider, narrower] = widerThenNarrower(change);
  if (!Object.hasOwn(narrower, 'enum')) {
    return [];
  }
  const extra = Object.hasOwn(wider, 'enum')
    ? missing(listOf(wider.enum), listOf(narrower.enum))
    : ['any value'];
  const verb = change.side === 'output' ? 'gained' : 'lost';
  return extra.length === 0 ? [] : [`${change.path}: enum ${verb} ${extra.join(', ')}`];
}

function propertyBreaks({ before, after, side, path }: Change): string[] {
  const newProps = asSchema(after.properties);
  return Object.entries(asSchema(before.properties)).flatMap(([name, schema]) =>
    Object.hasOwn(newProps, name)
      ? schemaBreaks({
          before: asSchema(schema),
          after: asSchema(newProps[name]),
          side,
          path: `${path}.${name}`,
        })
      : [`${path}.${name}: removed`],
  );
}

/** Output: a field always sent stays so. Input: no parameter becomes required. */
function requiredBreaks({ before, after, side, path }: Change): string[] {
  const [was, now] = [listOf(before.required), listOf(after.required)];
  if (side === 'output') {
    const kept = asSchema(after.properties);
    return missing(was, now)
      .filter((name) => Object.hasOwn(kept, name as string))
      .map((name) => `${path}.${String(name)}: no longer always sent`);
  }
  return missing(now, was).map((name) => `${path}.${String(name)}: now required`);
}

function closedBreaks({ before, after, side, path }: Change): string[] {
  const closes = before.additionalProperties !== false && after.additionalProperties === false;
  return side === 'input' && closes ? [`${path}: now refuses unknown properties`] : [];
}

function itemBreaks({ before, after, side, path }: Change): string[] {
  return Object.hasOwn(before, 'items')
    ? schemaBreaks({
        before: asSchema(before.items),
        after: asSchema(after.items),
        side,
        path: `${path}[]`,
      })
    : [];
}

/** The breaking changes of one schema, by rule. */
function schemaBreaks(change: Change): string[] {
  return [typeBreaks, enumBreaks, propertyBreaks, requiredBreaks, closedBreaks, itemBreaks].flatMap(
    (rule) => rule(change),
  );
}

/** The breaking changes of one tool that the contract `before` holds. */
function toolBreaks(name: string, tool: ToolContract, now: ToolContract | undefined): string[] {
  if (now === undefined) {
    return [`${name}: tool removed`];
  }
  const input = schemaBreaks({
    before: tool.inputSchema,
    after: now.inputSchema,
    side: 'input',
    path: `${name} input`,
  });
  if (tool.outputSchema === undefined) {
    return input;
  }
  const output =
    now.outputSchema === undefined
      ? [`${name} output: schema removed`]
      : schemaBreaks({
          before: tool.outputSchema,
          after: now.outputSchema,
          side: 'output',
          path: `${name} output`,
        });
  return [...input, ...output];
}

/** Every breaking change from the contract `before` to `after`: an empty list means compatible. */
function contractBreaks(before: ToolsContract, after: ToolsContract): string[] {
  return Object.entries(before.tools).flatMap(([name, tool]) =>
    toolBreaks(name, tool, after.tools[name]),
  );
}

/** The contract of a tools/list (modern era) for `major`, descriptions left out. */
function contractOf(
  tools: readonly { name: string; inputSchema: unknown; outputSchema?: unknown }[],
  major: number,
): ToolsContract {
  // A schema without its description keywords; the names under `properties` are kept, a field
  // called "description" included.
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(strip);
    }
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'description')
        .map(([key, inner]) => [
          key,
          key === 'properties'
            ? Object.fromEntries(
                Object.entries(asSchema(inner)).map(([name, s]) => [name, strip(s)]),
              )
            : strip(inner),
        ]),
    );
  };
  return {
    major,
    tools: Object.fromEntries(
      tools.map(({ name, inputSchema, outputSchema }) => [
        name,
        outputSchema === undefined
          ? { inputSchema: strip(inputSchema) as Schema }
          : {
              inputSchema: strip(inputSchema) as Schema,
              outputSchema: strip(outputSchema) as Schema,
            },
      ]),
    ),
  };
}

export type { ToolsContract };
export { contractBreaks, contractOf };
