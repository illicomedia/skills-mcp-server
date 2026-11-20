import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { TRUST_ANCHORS, TrustAnchors } from '../../dist/license/keys.js';
import { TrustedKey } from '../../dist/license/trusted-key.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';

/**
 * The SHA3-512 fingerprint of the shipped key's DER SPKI, pinned here as well as in trust.json:
 * replacing the production key is a deliberate change in two places.
 */
const SHIPPED_FINGERPRINT =
  // biome-ignore lint/security/noSecrets: the fingerprint of a public key, not a secret.
  'sha3-512:1df9ce9cb4051a47f0145dfa80965caf32470ac00bc876e954fa56abe2be9b9fa150d379c0f2dd41b5728f5ce48a5e2e2d8c540a02265b6ce7ef05b738496aea';

const SHIPPED_DIR = path.join(REPO_ROOT, 'src', 'license', 'keys');
const SHIPPED_PEM = fs.readFileSync(path.join(SHIPPED_DIR, 'fredo-qa-2026-10.pem'), 'utf8');

/** A key's SPKI PEM, as OpenSSL writes it. */
function spkiPem(key: crypto.KeyObject): string {
  return key.export({ type: 'spki', format: 'pem' }).toString();
}

/** A PEM PUBLIC KEY block around any DER bytes (one base64 line: the test keys are short). */
function pemOf(der: Buffer): string {
  return `-----BEGIN PUBLIC KEY-----\n${der.toString('base64')}\n-----END PUBLIC KEY-----\n`;
}

/** "sha3-512:<hex>" of a public key's DER SPKI. */
function fingerprintOf(pem: string): string {
  const der = crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' });
  return `sha3-512:${crypto.createHash('sha3-512').update(der).digest('hex')}`;
}

const ED25519 = crypto.generateKeyPairSync('ed25519');
const OTHER = crypto.generateKeyPairSync('ed25519');
const PUBLIC_PEM = spkiPem(ED25519.publicKey);
const OTHER_PEM = spkiPem(OTHER.publicKey);

/** What a license signature covers: some bytes, and ED25519's signature of them. */
const PAYLOAD = Buffer.from('{"license_id":"LIC-1"}');
const SIGNATURE = crypto.sign(null, PAYLOAD, ED25519.privateKey);

/** A trust.json listing `pem` (written as test.pem) under the id "test-key". */
function manifestFor(pem: string, fingerprint = fingerprintOf(pem)): object {
  return {
    releaseDate: '2026-01-01T00:00:00Z',
    keys: { 'test-key': { file: 'test.pem', fingerprint } },
  };
}

describe('license › keys', () => {
  const { root } = suiteProjects('fqa-trust-');

  /** Loads the trust anchors of a folder holding `manifest` (an object, or raw text) and files. */
  function load(manifest: object | string, files: Record<string, string> = {}): TrustAnchors {
    const dir = fs.mkdtempSync(path.join(root, 't-'));
    const text = typeof manifest === 'string' ? manifest : JSON.stringify(manifest);
    fs.writeFileSync(path.join(dir, 'trust.json'), text);
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    return TrustAnchors.load(dir);
  }

  test('the shipped anchors: one Ed25519 public key, pinned, and the release date', () => {
    const trust = JSON.parse(fs.readFileSync(path.join(SHIPPED_DIR, 'trust.json'), 'utf8'));
    assert.deepEqual(trust.keys, {
      'fredo-qa-2026-10': { file: 'fredo-qa-2026-10.pem', fingerprint: SHIPPED_FINGERPRINT },
    });
    const key = crypto.createPublicKey(SHIPPED_PEM);
    assert.equal(key.type, 'public');
    assert.equal(key.asymmetricKeyType, 'ed25519');
    assert.equal(fingerprintOf(SHIPPED_PEM), SHIPPED_FINGERPRINT);
    assert.ok(TRUST_ANCHORS.key('fredo-qa-2026-10') instanceof TrustedKey);
    assert.equal(TRUST_ANCHORS.releaseDate, trust.releaseDate);
  });

  test('a trusted key accepts exactly its own Ed25519 signature of exactly the payload', () => {
    // A CRLF key file holds the same key.
    const key = load(manifestFor(PUBLIC_PEM), {
      'test.pem': PUBLIC_PEM.replace(/\n/gu, '\r\n'),
    }).key('test-key');
    assert.ok(key instanceof TrustedKey);
    assert.equal(key.verifies(PAYLOAD, SIGNATURE), true);
    const changed = Buffer.from(SIGNATURE);
    changed[0] = (changed[0] + 1) % 256;
    const refused: [string, Buffer, Buffer][] = [
      ['other bytes', Buffer.from('{"license_id":"LIC-2"}'), SIGNATURE],
      ["another key's signature", PAYLOAD, crypto.sign(null, PAYLOAD, OTHER.privateKey)],
      ['a changed byte', PAYLOAD, changed],
      ['a byte short', PAYLOAD, SIGNATURE.subarray(0, 63)],
      ['a byte too many', PAYLOAD, Buffer.concat([SIGNATURE, Buffer.from([0])])],
      ['no signature', PAYLOAD, Buffer.alloc(0)],
    ];
    for (const [label, payload, signature] of refused) {
      assert.equal(key.verifies(payload, signature), false, label);
    }
  });

  test('load: each key id gets its own key and the release date; no key at all is the free mode', () => {
    const anchors = load(
      {
        releaseDate: '2026-01-01T00:00:00Z',
        keys: {
          'key-a': { file: 'a.pem', fingerprint: fingerprintOf(PUBLIC_PEM) },
          'key-b': { file: 'b.pem', fingerprint: fingerprintOf(OTHER_PEM) },
        },
      },
      { 'a.pem': PUBLIC_PEM, 'b.pem': OTHER_PEM },
    );
    assert.equal(anchors.releaseDate, '2026-01-01T00:00:00Z');
    assert.equal(anchors.key('key-a')?.verifies(PAYLOAD, SIGNATURE), true);
    assert.equal(anchors.key('key-b')?.verifies(PAYLOAD, SIGNATURE), false);
    for (const id of ['key-c', 'constructor', '__proto__', 'toString', '']) {
      assert.equal(anchors.key(id), undefined, id);
    }
    assert.equal(load({ releaseDate: '2026-01-01T00:00:00Z', keys: {} }).key('key-a'), undefined);
  });

  test('load: only one PEM public-key block, parsed by OpenSSL as an Ed25519 SPKI key, passes', () => {
    const pkcs8 = ED25519.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    const rsa = spkiPem(crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey);
    const ec = spkiPem(crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey);
    // OpenSSL accepts both of these non-canonical encodings of a valid key; this module does not.
    const der = ED25519.publicKey.export({ type: 'spki', format: 'der' });
    const trailing = pemOf(Buffer.concat([der, Buffer.from([0])]));
    const longForm = pemOf(Buffer.concat([Buffer.from([0x30, 0x81]), der.subarray(1)]));
    const refused: [string, string, RegExp][] = [
      ['a byte after the key', trailing, /not canonically encoded/u],
      ['a long-form DER length', longForm, /not canonically encoded/u],
      [
        'a private key',
        ED25519.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        /not one PEM public key/u,
      ],
      [
        'a private key under a public label',
        `-----BEGIN PUBLIC KEY-----\n${pkcs8}\n-----END PUBLIC KEY-----\n`,
        /not an SPKI public key/u,
      ],
      ['an RSA key', rsa, /not an Ed25519 key/u],
      ['an EC key', ec, /not an Ed25519 key/u],
      [
        'bytes that are no key',
        '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----\n',
        /not an SPKI public key/u,
      ],
      ['two keys in one file', `${PUBLIC_PEM}${OTHER_PEM}`, /not one PEM public key/u],
      ['text around the key', `trusted:\n${PUBLIC_PEM}`, /not one PEM public key/u],
      ['loose base64 (unused bits set)', SHIPPED_PEM.replace('fpU=', 'fpV='), /not strict base64/u],
    ];
    for (const [label, pem, reason] of refused) {
      assert.throws(
        () => load(manifestFor(pem, SHIPPED_FINGERPRINT), { 'test.pem': pem }),
        reason,
        label,
      );
    }
  });

  test('load: a key that does not match its pinned fingerprint is refused', () => {
    assert.throws(
      () => load(manifestFor(PUBLIC_PEM, fingerprintOf(OTHER_PEM)), { 'test.pem': PUBLIC_PEM }),
      /test\.pem does not match its pinned fingerprint/u,
    );
  });

  test('load: a trust.json of any other shape is refused', () => {
    const entry = { file: 'test.pem', fingerprint: fingerprintOf(PUBLIC_PEM) };
    const day = '2026-01-01T00:00:00Z';
    const refused: [unknown, RegExp][] = [
      ['not json', /not valid JSON/u],
      [[], /must be a JSON object/u],
      [{ releaseDate: day, keys: {}, extra: true }, /unknown field "extra"/u],
      [{ releaseDate: 'yesterday', keys: {} }, /releaseDate/u],
      [{ releaseDate: '2026-02-30T00:00:00Z', keys: {} }, /releaseDate/u],
      [{ releaseDate: day, keys: [] }, /keys must be an object/u],
      [{ releaseDate: day, keys: { 'Bad Id': entry } }, /key id "Bad Id"/u],
      [{ releaseDate: day, keys: { k: 'test.pem' } }, /entry "k" must be an object/u],
      [{ releaseDate: day, keys: { k: { ...entry, note: 'x' } } }, /unknown field "note"/u],
      [{ releaseDate: day, keys: { k: { ...entry, file: '../test.pem' } } }, /file of "k"/u],
      [
        { releaseDate: day, keys: { k: { ...entry, fingerprint: 'sha256:abcd' } } },
        /fingerprint of "k"/u,
      ],
    ];
    for (const [manifest, reason] of refused) {
      const raw = typeof manifest === 'string' ? manifest : JSON.stringify(manifest);
      assert.throws(() => load(raw, { 'test.pem': PUBLIC_PEM }), reason, raw);
    }
  });

  test('load: a key file that is missing stops the load', () => {
    const manifest = {
      releaseDate: '2026-01-01T00:00:00Z',
      keys: { k: { file: 'missing.pem', fingerprint: fingerprintOf(PUBLIC_PEM) } },
    };
    assert.throws(() => load(manifest), /cannot read missing\.pem/u);
  });
});
