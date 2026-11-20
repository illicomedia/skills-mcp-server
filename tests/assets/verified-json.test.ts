import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { JsonSchema } from '../../dist/assets/json-schema.js';
import { readVerifiedJson } from '../../dist/assets/verified-json.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';

const SCHEMA = JsonSchema.compile({
  type: 'object',
  required: ['items'],
  additionalProperties: false,
  properties: { items: { type: 'array', items: { type: 'string' } } },
});

const MAX = 1024;

function pinOf(bytes: string | Buffer): string {
  return `sha3-512:${crypto.createHash('sha3-512').update(bytes).digest('hex')}\n`;
}

describe('assets › verified-json', () => {
  const { root } = suiteProjects('fqa-verified-');

  /** A folder holding data.json with `text`, and its sidecar `pin` (none when null). */
  function folder(text: string, pin: string | null = pinOf(text)): string {
    const dir = fs.mkdtempSync(path.join(root, 'v-'));
    fs.writeFileSync(path.join(dir, 'data.json'), text);
    if (pin !== null) {
      fs.writeFileSync(path.join(dir, 'data.json.sha3-512'), pin);
    }
    return dir;
  }

  const read = (dir: string, file = 'data.json'): unknown =>
    readVerifiedJson(dir, file, SCHEMA, MAX);

  test('a pinned, valid file is returned frozen all the way down', () => {
    const data = read(folder('{"items":["a","b"]}')) as { items: string[] };
    assert.deepEqual(data, { items: ['a', 'b'] });
    assert.equal(Object.isFrozen(data), true);
    assert.equal(Object.isFrozen(data.items), true);
    // The pin may also be written without its final newline.
    const text = '{"items":[]}';
    assert.deepEqual(read(folder(text, pinOf(text).trimEnd())), { items: [] });
  });

  test('refused: no pin, a malformed pin, or bytes that do not match it', () => {
    const text = '{"items":["a"]}';
    const refused: [string | null, RegExp][] = [
      [null, /cannot read data\.json\.sha3-512/u],
      ['', /has no valid \.sha3-512 pin/u],
      [`sha256:${'0'.repeat(64)}\n`, /has no valid \.sha3-512 pin/u],
      [`${pinOf(text)}extra\n`, /has no valid \.sha3-512 pin/u],
      // Exactly one line: one final newline at most, nothing around it.
      [`${pinOf(text)}\n`, /has no valid \.sha3-512 pin/u],
      [` ${pinOf(text)}`, /has no valid \.sha3-512 pin/u],
      [`${pinOf(text).trimEnd()}\r\n`, /has no valid \.sha3-512 pin/u],
      [pinOf(`${text} `), /does not match its pinned SHA3-512 fingerprint/u],
    ];
    for (const [pin, reason] of refused) {
      assert.throws(() => read(folder(text, pin)), reason, String(pin));
    }
  });

  test('refused: a pinned file that is not JSON, or does not follow its schema', () => {
    assert.throws(() => read(folder('{items:')), /data\.json is not valid JSON/u);
    assert.throws(
      () => read(folder('{"items":["a",2]}')),
      /data\.json does not follow its schema: \$\.items\[1\]: must be string/u,
    );
  });

  test('refused: a file over its size cap, or a path outside the folder', () => {
    const big = `{"items":["${'x'.repeat(MAX)}"]}`;
    assert.throws(() => read(folder(big)), /cannot read data\.json/u);
    const dir = folder('{"items":[]}');
    assert.throws(() => read(dir, '../data.json'), /cannot read \.\.\/data\.json/u);
  });
});
