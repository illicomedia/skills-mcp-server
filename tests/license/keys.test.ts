import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import { STATUS_KEYS, TRUST_ANCHORS, TrustAnchors } from '../../dist/license/keys.js';
import { PUBLIC_KEYS, RELEASE_DATE, STATUS_PUBLIC_KEYS } from '../../dist/license/trust.js';
import { TrustedKey } from '../../dist/license/trusted-key.js';

/**
 * The SHA3-512 fingerprint of each shipped key's DER SPKI: replacing or adding a production key is
 * a deliberate change, made here and in trust.ts together.
 */
const SHIPPED_FINGERPRINTS = {
  'fredo-qa-2026-10':
    // biome-ignore lint/security/noSecrets: the fingerprint of a public key, not a secret.
    'sha3-512:1df9ce9cb4051a47f0145dfa80965caf32470ac00bc876e954fa56abe2be9b9fa150d379c0f2dd41b5728f5ce48a5e2e2d8c540a02265b6ce7ef05b738496aea',
};

/** The same for the status keys (D42): they sign the website's license status answers. */
const SHIPPED_STATUS_FINGERPRINTS = {
  'fredo-qa-status-2026-12':
    // biome-ignore lint/security/noSecrets: the fingerprint of a public key, not a secret.
    'sha3-512:727facdcb895b23820d41d71a2c3e7b75c30093af219f6b6b6881711d0b856c47b36aaedbd0f873fa8d517ed5cffb5d9ac57179b61261785812a60d8f748ffb5',
};

const SHIPPED_PEM = PUBLIC_KEYS['fredo-qa-2026-10'] as string;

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
const DAY = '2026-01-01T00:00:00Z';

/** What a license signature covers: some bytes, and ED25519's signature of them. */
const PAYLOAD = Buffer.from('{"license_id":"LIC-1"}');
const SIGNATURE = crypto.sign(null, PAYLOAD, ED25519.privateKey);

describe('license › keys', () => {
  test('the shipped anchors: the pinned Ed25519 keys, and the release date of trust.ts', () => {
    assert.deepEqual(
      Object.fromEntries(Object.entries(PUBLIC_KEYS).map(([id, pem]) => [id, fingerprintOf(pem)])),
      SHIPPED_FINGERPRINTS,
    );
    assert.equal(crypto.createPublicKey(SHIPPED_PEM).asymmetricKeyType, 'ed25519');
    assert.ok(TRUST_ANCHORS.key('fredo-qa-2026-10') instanceof TrustedKey);
    assert.equal(TRUST_ANCHORS.releaseDate, RELEASE_DATE);
    assert.ok(Object.isFrozen(PUBLIC_KEYS));
  });

  test('the shipped status keys: pinned, Ed25519, and none of them a license key', () => {
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(STATUS_PUBLIC_KEYS).map(([id, pem]) => [id, fingerprintOf(pem)]),
      ),
      SHIPPED_STATUS_FINGERPRINTS,
    );
    assert.ok(STATUS_KEYS.get('fredo-qa-status-2026-12') instanceof TrustedKey);
    const licenseFingerprints = new Set(Object.values(SHIPPED_FINGERPRINTS));
    for (const fingerprint of Object.values(SHIPPED_STATUS_FINGERPRINTS)) {
      assert.equal(licenseFingerprints.has(fingerprint), false);
    }
    assert.ok(Object.isFrozen(STATUS_PUBLIC_KEYS));
  });

  test('a trusted key accepts exactly its own Ed25519 signature of exactly the payload', () => {
    // A key written with CRLF line ends is the same key.
    const key = TrustAnchors.of(DAY, { k: PUBLIC_PEM.replace(/\n/gu, '\r\n') }).key('k');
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

  test('of: each key id gets its own key and the release date; no key at all is the free mode', () => {
    const anchors = TrustAnchors.of(DAY, { 'key-a': PUBLIC_PEM, 'key-b': OTHER_PEM });
    assert.equal(anchors.releaseDate, DAY);
    assert.equal(anchors.key('key-a')?.verifies(PAYLOAD, SIGNATURE), true);
    assert.equal(anchors.key('key-b')?.verifies(PAYLOAD, SIGNATURE), false);
    for (const id of ['key-c', 'constructor', '__proto__', 'toString', '']) {
      assert.equal(anchors.key(id), undefined, id);
    }
    assert.equal(TrustAnchors.of(DAY, {}).key('key-a'), undefined);
  });

  test('of: only one PEM public-key block, parsed by OpenSSL as an Ed25519 SPKI key, passes', () => {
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
      assert.throws(() => TrustAnchors.of(DAY, { 'test-key': pem }), reason, label);
    }
  });

  test('of: an error names the key that failed', () => {
    assert.throws(
      () => TrustAnchors.of(DAY, { good: PUBLIC_PEM, 'bad-key': 'not a key' }),
      /^Error: license trust: key bad-key is not one PEM public key$/u,
    );
  });

  test('of: a release date that is not a real UTC instant stops the load', () => {
    for (const date of [
      'yesterday',
      '2026-02-30T00:00:00Z',
      '2026-01-01',
      '2026-01-01T00:00:00.000Z',
      '',
    ]) {
      assert.throws(() => TrustAnchors.of(date, {}), /release date .* is not a UTC instant/u, date);
    }
  });
});
