import crypto from 'node:crypto';
import { LICENSE_SCHEMA_URL, LICENSE_SCHEMA_VERSION } from '../../dist/license/format.js';
import { TrustAnchors } from '../../dist/license/keys.js';
import { canonicalJson, type LicenseOptions } from '../../dist/license/license.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');

/** Trust anchors holding `publicKey` under `keyId`, for a build released on 2026-10-07. */
function testAnchors(keyId: string): TrustAnchors {
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return TrustAnchors.of('2026-10-07T00:00:00Z', { [keyId]: pem });
}

export const TEST_KEY_ID = 'test-key-1';

export const TEST_LICENSE_OPTIONS: LicenseOptions = {
  trust: testAnchors(TEST_KEY_ID),
  homeDir: '/nonexistent-home',
  projectRoot: '/nonexistent-project',
};

export function licenseBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    $schema: LICENSE_SCHEMA_URL,
    schema_version: LICENSE_SCHEMA_VERSION,
    license_id: 'LIC-2026-000123',
    licensee: 'Example Licensee Ltd',
    contact: 'licensee@example.invalid',
    tier: 'pro',
    seats: 10,
    issued_at: '2026-10-01T00:00:00Z',
    updates_until: '2027-10-01T00:00:00Z',
    binding: { kind: 'none' },
    key_id: TEST_KEY_ID,
    ...overrides,
  };
}

export function signLicense(
  body: Record<string, unknown>,
  key: crypto.KeyObject = privateKey,
): string {
  const signature = crypto.sign(null, Buffer.from(canonicalJson(body), 'utf8'), key);
  return JSON.stringify({ ...body, signature: signature.toString('base64') });
}

export function signedLicense(overrides: Record<string, unknown> = {}): string {
  return signLicense(licenseBody(overrides));
}
