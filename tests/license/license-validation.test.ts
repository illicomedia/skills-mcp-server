import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { canonicalJson, validateLicense } from '../../dist/license/license.js';
import { signedLicense, TEST_KEY_ID, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';

describe('license › license-validation', () => {
  test('License: canonicalJson with primitives and arrays', () => {
    assert.strictEqual(canonicalJson(123), '123');
    assert.strictEqual(canonicalJson('text'), '"text"');
    assert.strictEqual(canonicalJson(null), 'null');
    assert.strictEqual(canonicalJson([3, 1, 2]), '[3,1,2]');
    assert.strictEqual(canonicalJson([{ b: 1, a: 2 }]), '[{"a":2,"b":1}]');
  });

  test('License: validation edge cases and malformed payloads', () => {
    // File exceeding size limit
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-lic-edge-'));
    try {
      const bigFile = path.join(tmp, 'big-license.json');
      fs.writeFileSync(bigFile, 'a'.repeat(65_537));
      const bigRes = validateLicense(bigFile, TEST_LICENSE_OPTIONS);
      assert.strictEqual(bigRes.valid, false);
      assert.match(bigRes.message, /could not be used/u);

      // Non-object JSON in license file
      const nonObjDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-non-obj-'));
      try {
        const nonObjFile = path.join(nonObjDir, 'license.json');
        fs.writeFileSync(nonObjFile, '[1, 2, 3]');
        const nonObjRes = validateLicense(nonObjFile, TEST_LICENSE_OPTIONS);
        assert.strictEqual(nonObjRes.valid, false);
        assert.match(nonObjRes.message, /could not be used/u);
      } finally {
        fs.rmSync(nonObjDir, { recursive: true, force: true });
      }

      // Non-Ed25519 key (e.g. RSA) triggers non-Ed25519 branch
      const rsaKeys = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
      const rsaDoc = signedLicense({ key_id: 'rsa-key' });
      const rsaRes = validateLicense(rsaDoc, {
        ...TEST_LICENSE_OPTIONS,
        trustedKeys: { 'rsa-key': rsaKeys.publicKey },
      });
      assert.strictEqual(rsaRes.valid, false);
      assert.match(rsaRes.message, /not an Ed25519 key/u);

      // Signature verification failure exception (e.g. malformed PEM in trustedKeys throws in createPublicKey)
      const badKeyDoc = signedLicense({ key_id: 'bad-pem-key' });
      const badKeyRes = validateLicense(badKeyDoc, {
        ...TEST_LICENSE_OPTIONS,
        trustedKeys: { 'bad-pem-key': 'not a valid pem string' },
      });
      assert.strictEqual(badKeyRes.valid, false);
      assert.match(badKeyRes.message, /could not be verified/u);

      // Unsupported field
      assert.match(
        validateLicense(
          '{"schema_version":1,"license_id":"1","hacked_field":"bad"}',
          TEST_LICENSE_OPTIONS,
        ).message,
        /not supported/u,
      );

      // Empty string required field
      assert.match(
        validateLicense('{"schema_version":1,"license_id":""}', TEST_LICENSE_OPTIONS).message,
        /must be a non-empty string/u,
      );

      // Invalid tier
      const invalidTierJson = JSON.stringify({
        schema_version: 1,
        license_id: '1',
        licensee: 'a',
        contact: 'b',
        tier: 'gold',
        seats: 1,
        issued_at: '2026-01-01T00:00:00Z',
        updates_until: '2026-01-01T00:00:00Z',
        binding: { kind: 'none' },
        key_id: 'k',
        signature: 's',
      });
      assert.match(
        validateLicense(invalidTierJson, TEST_LICENSE_OPTIONS).message,
        /must be 'pro' or 'enterprise'/u,
      );

      // Invalid seats
      const invalidSeatsJson = JSON.stringify({
        schema_version: 1,
        license_id: '1',
        licensee: 'a',
        contact: 'b',
        tier: 'pro',
        seats: 0,
        issued_at: '2026-01-01T00:00:00Z',
        updates_until: '2026-01-01T00:00:00Z',
        binding: { kind: 'none' },
        key_id: 'k',
        signature: 's',
      });
      assert.match(
        validateLicense(invalidSeatsJson, TEST_LICENSE_OPTIONS).message,
        /positive integer/u,
      );

      // Invalid timestamp
      const invalidDateJson = JSON.stringify({
        schema_version: 1,
        license_id: '1',
        licensee: 'a',
        contact: 'b',
        tier: 'pro',
        seats: 1,
        issued_at: 'not-a-date',
        updates_until: '2026-01-01T00:00:00Z',
        binding: { kind: 'none' },
        key_id: 'k',
        signature: 's',
      });
      assert.match(
        validateLicense(invalidDateJson, TEST_LICENSE_OPTIONS).message,
        /ISO-8601 UTC timestamp/u,
      );

      // Invalid binding (wrong kind, null, array)
      for (const binding of [{ kind: 'hardware-dongle' }, null, []]) {
        const invalidBindingJson = JSON.stringify({
          schema_version: 1,
          license_id: '1',
          licensee: 'a',
          contact: 'b',
          tier: 'pro',
          seats: 1,
          issued_at: '2026-01-01T00:00:00Z',
          updates_until: '2026-01-01T00:00:00Z',
          binding,
          key_id: 'k',
          signature: 's',
        });
        assert.match(
          validateLicense(invalidBindingJson, TEST_LICENSE_OPTIONS).message,
          /binding kind must be 'none'/u,
          String(binding),
        );
      }

      // Invalid signature base64
      const invalidSigJson = JSON.stringify({
        schema_version: 1,
        license_id: '1',
        licensee: 'a',
        contact: 'b',
        tier: 'pro',
        seats: 1,
        issued_at: '2026-01-01T00:00:00Z',
        updates_until: '2026-01-01T00:00:00Z',
        binding: { kind: 'none' },
        key_id: TEST_KEY_ID,
        signature: 'not valid base64!!!',
      });
      assert.match(validateLicense(invalidSigJson, TEST_LICENSE_OPTIONS).message, /valid base64/u);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('validateLicense: uses the release date of this build by default', () => {
    const { releaseDate: _ignored, ...options } = TEST_LICENSE_OPTIONS;
    assert.equal(typeof validateLicense(signedLicense(), options).tier, 'string');
  });
});
