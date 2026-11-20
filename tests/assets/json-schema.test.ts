import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { JsonSchema } from '../../dist/assets/json-schema.js';

/** The problem `value` has against `schema` (compiled), or null. */
function problem(schema: object, value: unknown): string | null {
  return JsonSchema.compile(schema).problem(value);
}

describe('assets › json-schema', () => {
  test('compile refuses a keyword it does not check, and a malformed argument', () => {
    const refused: [unknown, RegExp][] = [
      [5, /# is not a schema object/u],
      [{ oneOf: [] }, /unsupported keyword "oneOf" at #/u],
      [{ format: 'date-time' }, /unsupported keyword "format"/u],
      [{ properties: { a: { if: {} } } }, /unsupported keyword "if" at #\/properties\/a/u],
      [{ items: { anyOf: [] } }, /unsupported keyword "anyOf" at #\/items/u],
      [{ $defs: { x: { not: {} } } }, /unsupported keyword "not" at #\/\$defs\/x/u],
      [{ additionalProperties: true }, /bad argument of "additionalProperties"/u],
      [{ type: 'text' }, /bad argument of "type"/u],
      [{ type: [] }, /bad argument of "type"/u],
      [{ minLength: -1 }, /bad argument of "minLength"/u],
      [{ maxItems: 1.5 }, /bad argument of "maxItems"/u],
      [{ minimum: '1' }, /bad argument of "minimum"/u],
      [{ pattern: '(' }, /bad argument of "pattern"/u],
      [{ pattern: 5 }, /bad argument of "pattern"/u],
      [{ enum: [] }, /bad argument of "enum"/u],
      [{ enum: [{}] }, /bad argument of "enum"/u],
      [{ const: [] }, /bad argument of "const"/u],
      [{ required: [1] }, /bad argument of "required"/u],
      [{ uniqueItems: false }, /bad argument of "uniqueItems"/u],
      [{ properties: [] }, /bad argument of "properties"/u],
      [{ $ref: '#/definitions/x' }, /bad argument of "\$ref"/u],
      [{ $ref: '#/$defs/missing' }, /#\/\$defs\/missing names no definition/u],
      [{ $defs: { x: 1 } }, /#\/\$defs\/x is not a schema object/u],
    ];
    for (const [schema, reason] of refused) {
      assert.throws(() => JsonSchema.compile(schema), reason, JSON.stringify(schema));
    }
  });

  test('annotations check nothing; a valid value has no problem', () => {
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'https://example.invalid/s.json',
      $comment: 'c',
      title: 't',
      description: 'd',
      default: 1,
      examples: [1],
      type: 'integer',
    };
    assert.equal(problem(schema, 3), null);
  });

  test('type: each JSON type, and a list of types', () => {
    const cases: [string | string[], unknown, unknown][] = [
      ['object', {}, []],
      ['array', [], {}],
      ['integer', 2, 2.5],
      ['number', 2.5, '2'],
      ['string', 's', 1],
      ['boolean', false, 0],
      ['null', null, 0],
      [['string', 'null'], null, 1],
    ];
    for (const [type, ok, bad] of cases) {
      assert.equal(problem({ type }, ok), null, JSON.stringify(type));
      assert.match(problem({ type }, bad) ?? '', /^\$: must be /u, JSON.stringify(type));
    }
  });

  test('objects: required, no additional property, properties checked at their path', () => {
    const schema = {
      type: 'object',
      required: ['a'],
      additionalProperties: false,
      properties: { a: { type: 'string' }, b: { type: 'integer' } },
    };
    assert.equal(problem(schema, { a: 'x', b: 1 }), null);
    assert.equal(problem(schema, { a: 'x' }), null);
    assert.equal(problem(schema, { b: 1 }), '$: "a" is required');
    assert.equal(problem(schema, { a: 'x', c: 1 }), '$: "c" is not allowed');
    assert.equal(problem(schema, { a: 'x', b: 'y' }), '$.b: must be integer');
    // Object keywords say nothing about other types (type does).
    assert.equal(problem({ required: ['a'], additionalProperties: false }, 'text'), null);
  });

  test('arrays: items at their index, sizes, unique items', () => {
    const schema = {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 2,
      uniqueItems: true,
    };
    assert.equal(problem(schema, ['a', 'b']), null);
    assert.equal(problem(schema, ['a', 2]), '$[1]: must be string');
    assert.equal(problem(schema, []), '$: needs at least 1 items');
    assert.equal(problem(schema, ['a', 'b', 'c']), '$: holds at most 2 items');
    assert.equal(problem(schema, ['a', 'a']), '$: items must be unique');
    assert.equal(problem({ minItems: 1 }, 'text'), null);
  });

  test('strings: pattern (Unicode), lengths in code points', () => {
    const schema = { type: 'string', pattern: '^[a-z]+$', minLength: 2, maxLength: 3 };
    assert.equal(problem(schema, 'ab'), null);
    assert.equal(problem(schema, 'aB'), '$: does not match ^[a-z]+$');
    assert.equal(problem(schema, 'a'), '$: is too short');
    assert.equal(problem(schema, 'abcd'), '$: is too long');
    assert.equal(problem({ maxLength: 2 }, '😀😀'), null, 'two code points, four UTF-16 units');
    assert.equal(problem({ pattern: '^\\p{Lu}$' }, 'É'), null);
    assert.equal(problem({ pattern: 'x', minLength: 9 }, 5), null);
  });

  test('numbers: minimum and maximum', () => {
    const schema = { type: 'integer', minimum: 1, maximum: 3 };
    assert.equal(problem(schema, 1), null);
    assert.equal(problem(schema, 3), null);
    assert.equal(problem(schema, 0), '$: must be at least 1');
    assert.equal(problem(schema, 4), '$: must be at most 3');
    assert.equal(problem({ minimum: 1 }, 'text'), null);
  });

  test('each keyword says nothing about a value of another type (type does)', () => {
    /** Each keyword, with the one JSON type it checks. */
    const schemas: [object, string][] = [
      [{ required: ['a'] }, 'object'],
      [{ additionalProperties: false }, 'object'],
      [{ properties: { a: { type: 'string' } } }, 'object'],
      [{ items: { type: 'string' } }, 'array'],
      [{ minItems: 9 }, 'array'],
      [{ maxItems: 0 }, 'array'],
      [{ uniqueItems: true }, 'array'],
      [{ pattern: '^x$' }, 'string'],
      [{ minLength: 9 }, 'string'],
      [{ maxLength: 0 }, 'string'],
      [{ minimum: 9 }, 'number'],
      [{ maximum: 0 }, 'number'],
    ];
    const values: [unknown, string][] = [
      [null, 'null'],
      [true, 'boolean'],
      [5, 'number'],
      ['text', 'string'],
      [[1, 1], 'array'],
      [{ a: 1, b: 2 }, 'object'],
    ];
    for (const [schema, checks] of schemas) {
      for (const [value, type] of values.filter(([, valueType]) => valueType !== checks)) {
        assert.equal(problem(schema, value), null, `${JSON.stringify(schema)} on a ${type}`);
      }
    }
  });

  test('enum and const compare JSON values', () => {
    assert.equal(problem({ enum: ['a', 1, null] }, 1), null);
    assert.equal(problem({ enum: ['a', 1] }, '1'), '$: must be one of "a", 1');
    assert.equal(problem({ const: 1 }, 1), null);
    assert.equal(problem({ const: 1 }, true), '$: must be 1');
  });

  test('$ref resolves a definition of the same schema, at the path of the value', () => {
    const schema = {
      $defs: { id: { type: 'string', pattern: '^[a-z]+$' } },
      type: 'object',
      properties: { ids: { type: 'array', items: { $ref: '#/$defs/id' } } },
    };
    assert.equal(problem(schema, { ids: ['a', 'b'] }), null);
    assert.equal(problem(schema, { ids: ['a', 'B'] }), '$.ids[1]: does not match ^[a-z]+$');
  });
});
