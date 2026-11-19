import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { assertPublicPem, parseTrustManifest } from '../../dist/license/keys.js';

describe('license › keys-parse', () => {
  test('parseTrustManifest: accepts a valid manifest', () => {
    const manifest = parseTrustManifest(
      JSON.stringify({
        releaseDate: '2026-01-01T00:00:00Z',
        keys: { k1: 'test.pem' },
      }),
    );
    assert.equal(manifest.releaseDate, '2026-01-01T00:00:00Z');
    assert.deepEqual(manifest.keys, { k1: 'test.pem' });
  });

  test('parseTrustManifest: rejects invalid shapes', () => {
    assert.throws(() => parseTrustManifest('[]'), /must be a JSON object/u);
    assert.throws(() => parseTrustManifest('null'), /must be a JSON object/u);
    assert.throws(
      () => parseTrustManifest(JSON.stringify({ releaseDate: 'yesterday', keys: {} })),
      /releaseDate must be an ISO-8601/u,
    );
    assert.throws(
      () => parseTrustManifest(JSON.stringify({ releaseDate: '2026-01-01T00:00:00Z', keys: [] })),
      /keys must be an object/u,
    );
    assert.throws(
      () =>
        parseTrustManifest(
          JSON.stringify({ releaseDate: '2026-01-01T00:00:00Z', keys: { '': 'a.pem' } }),
        ),
      /key id must be a non-empty string/u,
    );
    assert.throws(
      () =>
        parseTrustManifest(
          JSON.stringify({
            releaseDate: '2026-01-01T00:00:00Z',
            keys: { k: 'not-a-pem' },
          }),
        ),
      /must name a \.pem file/u,
    );
  });

  test('assertPublicPem: accepts a public key and rejects private material', () => {
    const pub = '-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----';
    assert.equal(assertPublicPem(`  ${pub}  `, 'x.pem'), `${pub}\n`);
    assert.throws(
      () =>
        assertPublicPem('-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----', 'x.pem'),
      /not a public key/u,
    );
    assert.throws(() => assertPublicPem('not a key', 'x.pem'), /not a public key/u);
  });
});
