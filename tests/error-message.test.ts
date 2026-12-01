import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { errorMessage } from '../dist/error-message.js';

describe('error-message', () => {
  test('an Error gives its message; anything else thrown gives its text', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom');
    assert.equal(errorMessage('raw'), 'raw');
    assert.equal(errorMessage(42), '42');
    assert.equal(errorMessage(undefined), 'undefined');
  });
});
