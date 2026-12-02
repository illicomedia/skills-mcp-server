import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { isObject, own } from '../dist/json.js';

describe('json', () => {
  test('isObject: a plain JSON object, never null, an array or a scalar', () => {
    for (const value of [{}, { a: 1 }, Object.create(null), JSON.parse('{"__proto__":1}')]) {
      assert.equal(isObject(value), true, JSON.stringify(value));
    }
    for (const value of [null, undefined, [], [1], 'x', 0, true, () => ({})]) {
      assert.equal(isObject(value), false, String(value));
    }
  });

  test('own: an own property only; an inherited or prototype key never counts as sent', () => {
    assert.equal(own({ a: 1 }, 'a'), 1);
    assert.equal(own({ a: 1 }, 'b'), undefined);
    assert.equal(own(Object.create({ a: 1 }), 'a'), undefined, 'inherited');
    assert.equal(own({}, 'toString'), undefined);
    assert.equal(own({}, 'constructor'), undefined);
    const smuggled = JSON.parse('{"__proto__":{"a":1}}');
    assert.equal(own(smuggled, 'a'), undefined, 'hidden under __proto__');
    assert.deepEqual(own(smuggled, '__proto__'), { a: 1 }, 'a key named __proto__ is its own');
  });
});
