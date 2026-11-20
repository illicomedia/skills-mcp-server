import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { LICENSE_SCHEMA_URL, LICENSE_SCHEMA_VERSION } from '../../dist/license/format.js';
import { canonicalJson, validateLicense } from '../../dist/license/license.js';
import {
  licenseBody,
  signedLicense,
  signLicense,
  TEST_LICENSE_OPTIONS,
} from '../helpers/license-fixture.ts';
import { sortedText } from '../helpers/sort.ts';

describe('license › license', () => {
  test('License: no license source runs in free mode', () => {
    const res = validateLicense(undefined, TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, false);
    assert.equal(res.tier, 'free');
    assert.equal(res.keyType, 'none');
    assert.equal(res.fallbackMode, true);
  });

  test('License: a correctly signed pro license unlocks pro', () => {
    const res = validateLicense(signedLicense(), TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, true);
    assert.equal(res.tier, 'pro');
    assert.equal(res.keyType, 'signed');
    assert.equal(res.customerName, 'Example Licensee Ltd');
    assert.equal(res.licenseId, 'LIC-2026-000123');
    assert.equal(res.updatesUntil, '2027-10-01T00:00:00Z');
  });

  test('License: a correctly signed enterprise license unlocks enterprise', () => {
    const res = validateLicense(signedLicense({ tier: 'enterprise' }), TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, true);
    assert.equal(res.tier, 'enterprise');
  });

  test('License: legacy prefix keys no longer unlock anything', () => {
    for (const key of [
      'fqa_live_ent_bigcorp_7fffffff_abcdef123456',
      'fqa_live_pro_acme_7fffffff_abcdef123456',
      'fqa_test_anything',
    ]) {
      const res = validateLicense(key, TEST_LICENSE_OPTIONS);
      assert.equal(res.valid, false, key);
      assert.equal(res.tier, 'free', key);
    }
  });

  test('License: a tampered field invalidates the signature', () => {
    const tampered = JSON.parse(signedLicense()) as Record<string, unknown>;
    tampered.tier = 'enterprise';
    const res = validateLicense(JSON.stringify(tampered), TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, false);
    assert.equal(res.tier, 'free');
    assert.match(res.message, /signature/iu);
  });

  test('License: an extended updates_until is rejected as tampering', () => {
    const tampered = JSON.parse(signedLicense()) as Record<string, unknown>;
    tampered.updates_until = '2099-01-01T00:00:00Z';
    assert.equal(validateLicense(JSON.stringify(tampered), TEST_LICENSE_OPTIONS).valid, false);
  });

  test('License: a license signed by an untrusted key is rejected', () => {
    const { privateKey: rogue } = crypto.generateKeyPairSync('ed25519');
    const res = validateLicense(signLicense(licenseBody(), rogue), TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, false);
    assert.match(res.message, /signature/iu);
  });

  test('License: an unknown key id is rejected', () => {
    const res = validateLicense(signedLicense({ key_id: 'other' }), TEST_LICENSE_OPTIONS);
    assert.equal(res.valid, false);
    assert.match(res.message, /key id/iu);
  });

  test('License: a build released after updates_until runs in free mode', () => {
    const res = validateLicense(signedLicense({ updates_until: '2026-10-06T23:59:59Z' }), {
      ...TEST_LICENSE_OPTIONS,
    });
    assert.equal(res.valid, false);
    assert.equal(res.isExpired, true);
    assert.equal(res.tier, 'free');
  });

  test('License: retention does not depend on the current date', () => {
    // The test anchors' release date is 2026-10-07: the last day covered unlocks this build.
    const res = validateLicense(
      signedLicense({ updates_until: '2026-10-07T00:00:00Z' }),
      TEST_LICENSE_OPTIONS,
    );
    assert.equal(res.valid, true);
  });

  test('License: malformed documents are rejected without throwing', () => {
    for (const source of ['{', '{"tier":"pro"}', '[]', signedLicense({ seats: 0 })]) {
      const res = validateLicense(source, TEST_LICENSE_OPTIONS);
      assert.equal(res.valid, false, source);
      assert.equal(res.tier, 'free', source);
    }
  });

  test('License: unsupported binding kinds are rejected', () => {
    const res = validateLicense(
      signedLicense({ binding: { kind: 'github_org', org: 'x' } }),
      TEST_LICENSE_OPTIONS,
    );
    assert.equal(res.valid, false);
    assert.match(res.message, /binding/iu);
  });

  test('License: discovery order is env file, user config, then project file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-license-'));
    try {
      const home = path.join(dir, 'home');
      const project = path.join(dir, 'project');
      fs.mkdirSync(path.join(home, '.config', 'fredo-qa'), { recursive: true });
      fs.mkdirSync(project);
      fs.writeFileSync(path.join(project, '.qa-license.json'), signedLicense({ licensee: 'P' }));
      const base = { ...TEST_LICENSE_OPTIONS, homeDir: home, projectRoot: project };
      assert.equal(validateLicense(undefined, base).customerName, 'P');

      fs.writeFileSync(
        path.join(home, '.config', 'fredo-qa', 'license.json'),
        signedLicense({ licensee: 'U' }),
      );
      assert.equal(validateLicense(undefined, base).customerName, 'U');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('License: an explicit path to a license file is accepted', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-license-'));
    try {
      const file = path.join(dir, 'license.json');
      fs.writeFileSync(file, signedLicense());
      assert.equal(validateLicense(file, TEST_LICENSE_OPTIONS).valid, true);
      assert.equal(
        validateLicense(path.join(dir, 'missing.json'), TEST_LICENSE_OPTIONS).valid,
        false,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('License: canonical JSON sorts keys recursively and drops whitespace', () => {
    assert.equal(
      canonicalJson({ b: 1, a: { d: [1, 'x'], c: null } }),
      '{"a":{"c":null,"d":[1,"x"]},"b":1}',
    );
  });

  test('License: release builds ship only public keys as PEM files, never in source', () => {
    const keysDir = new URL('../../dist/license/keys/', import.meta.url);
    const pems = fs.readdirSync(keysDir).filter((file) => file.endsWith('.pem'));
    assert.ok(pems.length > 0);
    const loaders = ['keys.js', 'trusted-key.js', 'license.js'].map((file) =>
      fs.readFileSync(new URL(`../../dist/license/${file}`, import.meta.url), 'utf8'),
    );
    for (const file of pems) {
      const pem = fs.readFileSync(new URL(file, keysDir), 'utf8');
      assert.equal(crypto.createPublicKey(pem).asymmetricKeyType, 'ed25519', file);
      assert.doesNotMatch(pem, /PRIVATE/u, file);
      // Key material must not be compiled into JS — only loaded from keys/*.pem.
      const body = pem.replace(/-----[^-]+-----|\s/gu, '');
      assert.ok(body.length > 0);
      for (const loader of loaders) {
        assert.equal(loader.includes(body), false, file);
      }
    }
    const license = fs.readFileSync(
      new URL('../../dist/license/license.js', import.meta.url),
      'utf8',
    );
    assert.doesNotMatch(license, /fqa_test_|fqa_live_/u);
  });

  test('License format v1: schema_version is required and future versions ask for a newer server', () => {
    const { schema_version: _omitted, ...withoutVersion } = licenseBody();
    const missing = validateLicense(signLicense(withoutVersion), TEST_LICENSE_OPTIONS);
    assert.equal(missing.valid, false);
    assert.match(missing.message, /schema_version must be 1/u);

    const future = validateLicense(signedLicense({ schema_version: 2 }), TEST_LICENSE_OPTIONS);
    assert.equal(future.valid, false);
    assert.match(future.message, /license format requires a newer MCP server/u);

    const wrongSchema = validateLicense(
      signedLicense({ $schema: 'https://example.invalid/other.json' }),
      TEST_LICENSE_OPTIONS,
    );
    assert.equal(wrongSchema.valid, false);
    assert.match(wrongSchema.message, /\$schema must be/u);

    const { $schema: _noLink, ...withoutSchemaLink } = licenseBody();
    assert.equal(validateLicense(signLicense(withoutSchemaLink), TEST_LICENSE_OPTIONS).valid, true);
  });

  test('License format v1: the published JSON Schema matches the fields enforced by the verifier', () => {
    const schemaPath = path.resolve(import.meta.dirname, '../../schemas/qa-license-v1.schema.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as {
      $id: string;
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, { const?: unknown }>;
    };
    assert.equal(schema.$id, LICENSE_SCHEMA_URL);
    assert.equal(schema.additionalProperties, false);
    assert.equal(schema.properties.schema_version.const, LICENSE_SCHEMA_VERSION);
    assert.equal(schema.properties.$schema.const, LICENSE_SCHEMA_URL);

    const fixture = JSON.parse(signedLicense()) as Record<string, unknown>;
    assert.deepEqual(sortedText(Object.keys(schema.properties)), sortedText(Object.keys(fixture)));
    assert.deepEqual(
      sortedText(schema.required),
      sortedText(Object.keys(fixture).filter((key) => key !== '$schema')),
    );
  });

  test('canonical JSON golden vector shared with the PHP license issuer', () => {
    // Same vector as tests/php/CoreUnitsTest.php: both implementations must sign identical bytes.
    assert.equal(
      canonicalJson({
        z: { kind: 'none' },
        seats: 2,
        a: [1, { b: '\u00e9/\u2028' }],
        $schema: 's',
      }),
      '{"$schema":"s","a":[1,{"b":"\u00e9/\u2028"}],"seats":2,"z":{"kind":"none"}}',
    );
  });
});
