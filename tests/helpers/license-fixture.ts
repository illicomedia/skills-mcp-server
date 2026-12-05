import crypto from 'node:crypto';
import {
  LICENSE_SCHEMA_URL,
  LICENSE_SCHEMA_VERSION,
  SEAT_SCHEMA_URL,
  SEAT_SCHEMA_VERSION,
} from '../../dist/license/format.js';
import { TrustAnchors, trustedKeys } from '../../dist/license/keys.js';
import { canonicalJson, type LicenseOptions } from '../../dist/license/license.js';
import type { StatusCheckOptions } from '../../dist/license/status.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');

/** Trust anchors holding `publicKey` under `keyId`, for a build released on 2026-10-07. */
function testAnchors(keyId: string): TrustAnchors {
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return TrustAnchors.of('2026-10-07T00:00:00Z', { [keyId]: pem });
}

/** The status key of the tests: the website's status signer, played locally. */
const status = crypto.generateKeyPairSync('ed25519');

const TEST_STATUS_KEY_ID = 'test-status-1';

/** The status keys the tests trust. */
const TEST_STATUS_KEYS = trustedKeys({
  [TEST_STATUS_KEY_ID]: status.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
});

export const TEST_KEY_ID = 'test-key-1';

/** `fields` signed as the website signs a status answer (canonical JSON, Ed25519). */
export function signStatus(
  fields: Record<string, string>,
  key: crypto.KeyObject = status.privateKey,
): Record<string, string> {
  const body = { key_id: TEST_STATUS_KEY_ID, ...fields };
  const signature = crypto.sign(null, Buffer.from(canonicalJson(body), 'utf8'), key);
  return { ...body, signature: signature.toString('base64') };
}

/**
 * A status service that answers `answer` to every check (the license service, played locally):
 * the tests never reach the network. Each request is recorded in `requests`.
 */
export function fakeStatus(
  answer: (request: Record<string, string>) => Response | Promise<Response> = (request) =>
    Response.json(signStatus({ ...request, status: 'active', checked_at: '2026-12-05T00:00:00Z' })),
  requests: Record<string, string>[] = [],
): StatusCheckOptions {
  return {
    keys: TEST_STATUS_KEYS,
    fetch: (_url, init) => {
      const { server_version: _version, ...request } = JSON.parse(String(init.body)) as Record<
        string,
        string
      >;
      requests.push(request);
      return Promise.resolve(answer(request));
    },
  };
}

export const TEST_LICENSE_OPTIONS: LicenseOptions = {
  trust: testAnchors(TEST_KEY_ID),
  homeDir: '/nonexistent-home',
  projectRoot: '/nonexistent-project',
  status: fakeStatus(),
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

/** The instant the seat tests run at: an injected clock, never the day the tests run. */
export const SEAT_NOW = Date.parse('2026-11-20T12:00:00Z');

/** The test trust anchors, checked at SEAT_NOW (or at `now`). */
export function seatOptions(now: number = SEAT_NOW): LicenseOptions {
  return { ...TEST_LICENSE_OPTIONS, now: () => now };
}

/** A seat file's fields (format 2): issued at 09:30 on SEAT_NOW's day for 30 days, the spec example. */
export function seatBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    $schema: SEAT_SCHEMA_URL,
    schema_version: SEAT_SCHEMA_VERSION,
    license_id: 'LIC-2026-000123',
    org_id: 'ORG-4H7D9Q',
    team_id: 'TEAM-2B6C1X',
    seat_id: 'SEAT-8F3K2M',
    tier: 'pro',
    issued_at: '2026-11-20T09:30:00Z',
    valid_until: '2026-12-20T09:30:00Z',
    updates_until: '2027-11-20T00:00:00Z',
    key_id: TEST_KEY_ID,
    ...overrides,
  };
}

/** A seat file signed by the test key, with `overrides` applied before signing. */
export function signedSeat(overrides: Record<string, unknown> = {}): string {
  return signLicense(seatBody(overrides));
}
