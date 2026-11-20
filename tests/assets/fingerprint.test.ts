import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fingerprintOf, isFingerprint } from '../../dist/assets/fingerprint.js';

// The SHA3-512 test vectors of NIST FIPS 202 (the empty message and "abc"): an oracle that does not
// depend on this implementation.
const EMPTY =
  // biome-ignore lint/security/noSecrets: a published FIPS 202 test vector, not a secret.
  'sha3-512:a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26';
const ABC =
  // biome-ignore lint/security/noSecrets: a published FIPS 202 test vector, not a secret.
  'sha3-512:b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0';

describe('assets › fingerprint', () => {
  test('fingerprintOf is the SHA3-512 of the bytes, written "sha3-512:<hex>"', () => {
    assert.equal(fingerprintOf(''), EMPTY);
    assert.equal(fingerprintOf('abc'), ABC);
    assert.equal(fingerprintOf(Buffer.from('abc')), ABC);
    assert.equal(fingerprintOf(new Uint8Array([0x61, 0x62, 0x63])), ABC);
  });

  test('a string is fingerprinted as its UTF-8 bytes', () => {
    // biome-ignore lint/security/noSecrets: sample text with multi-byte characters, not a secret.
    const text = 'é€😀\r\n';
    assert.equal(fingerprintOf(text), fingerprintOf(Buffer.from(text, 'utf8')));
    assert.notEqual(fingerprintOf(text), fingerprintOf(Buffer.from(text, 'latin1')));
  });

  test('isFingerprint accepts exactly the form fingerprintOf writes', () => {
    assert.equal(isFingerprint(EMPTY), true);
    const hex = EMPTY.slice('sha3-512:'.length);
    for (const value of [
      hex, // no algorithm
      `sha256:${hex}`, // another algorithm
      `SHA3-512:${hex}`, // the algorithm in upper case
      `sha3-512:${hex.toUpperCase()}`, // hex in upper case
      `sha3-512:${hex.slice(1)}`, // a digit short
      `sha3-512:${hex}0`, // a digit too many
      `${EMPTY}\n`, // a line, not a fingerprint
      ` ${EMPTY}`,
      '',
      null,
      42,
      [EMPTY],
    ]) {
      assert.equal(isFingerprint(value), false, JSON.stringify(value));
    }
  });
});
