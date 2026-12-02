import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { packageScripts } from '../../../../dist/audit/languages/node/package-json.js';

describe('audit › languages › node › package-json', () => {
  test('the scripts a package.json declares: names with a command', () => {
    const scripts = packageScripts(JSON.stringify({ scripts: { test: 'node --test', qa: 'x' } }));
    assert.deepEqual([...scripts].sort(), ['qa', 'test']);
  });

  test('a script without a command is no script (A36)', () => {
    const text = JSON.stringify({
      scripts: { test: true, qa: '', lint: '   ', check: 1, build: null, ok: 'tsc' },
    });
    assert.deepEqual([...packageScripts(text)], ['ok']);
  });

  test('no file, not JSON, or no scripts object: no scripts', () => {
    for (const text of [
      null,
      '',
      '{',
      '[]',
      'null',
      '{"scripts":[]}',
      '{"scripts":"test"}',
      '{}',
    ]) {
      assert.equal(packageScripts(text).size, 0, String(text));
    }
  });

  test('an inherited name is never a script', () => {
    assert.equal(packageScripts('{"scripts":{}}').has('constructor'), false);
    assert.equal(packageScripts('{"scripts":{"__proto__":"x"}}').has('toString'), false);
  });
});
