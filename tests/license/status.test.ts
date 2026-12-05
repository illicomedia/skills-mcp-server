import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import type { LicenseValidationResult } from '../../dist/license/license.js';
import { confirmLicense, STATUS_URL } from '../../dist/license/status.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { SERVER_VERSION } from '../../dist/version.js';
import {
  fakeStatus,
  SEAT_NOW,
  seatBody,
  seatOptions,
  signedLicense,
  signLicense,
  signStatus,
  TEST_LICENSE_OPTIONS,
} from '../helpers/license-fixture.ts';
import { callToolText } from '../helpers/mcp-fixture.ts';

// D42, D43: a paid license is confirmed with the website before every paid call; anything but a
// signed, matching, good answer is the free tier for that call (fail closed).

const PRO: LicenseValidationResult = {
  valid: true,
  tier: 'pro',
  keyType: 'signed',
  licenseId: 'lic_0123456789',
  isExpired: false,
  fallbackMode: false,
  message: 'Signed pro license verified. Pro skills unlocked.',
};

const CHECKED_AT = '2026-12-05T10:00:00Z';

/** A service answering `status` for the request, signed; `tweak` alters the fields first. */
const answering = (
  status: string,
  tweak: (f: Record<string, string>) => Record<string, string> = (f) => f,
) =>
  fakeStatus((request) =>
    Response.json(signStatus(tweak({ ...request, status, checked_at: CHECKED_AT }))),
  );

/** A service answering `response` as it is. */
const raw = (response: () => Response | Promise<Response>) => fakeStatus(() => response());

describe('license › status', () => {
  test('active and expired keep the tier: expired files keep their updates_until promise', async () => {
    for (const status of ['active', 'expired']) {
      assert.deepEqual(await confirmLicense(PRO, answering(status)), PRO, status);
    }
  });

  test('suspended, revoked and unknown are the free tier, saying why', async () => {
    for (const [status, reason] of [
      ['suspended', /is suspended/u],
      ['revoked', /replaced by a new key/u],
      ['unknown', /not known to the license service/u],
    ] as const) {
      const result = await confirmLicense(PRO, answering(status));
      assert.equal(result.valid, false, status);
      assert.equal(result.tier, 'free', status);
      assert.equal(result.fallbackMode, true, status);
      assert.equal(result.licenseId, PRO.licenseId, status);
      assert.match(result.message, reason, status);
      assert.match(result.message, /Free tier active/u, status);
    }
  });

  test('a free or unverified license is never sent anywhere', async () => {
    const requests: Record<string, string>[] = [];
    const service = fakeStatus(undefined, requests);
    const free = { ...PRO, valid: false, tier: 'free' as const };
    assert.equal(await confirmLicense(free, service), free);
    const freeTier = { ...PRO, tier: 'free' as const };
    assert.equal(await confirmLicense(freeTier, service), freeTier);
    assert.deepEqual(requests, []);
  });

  test('the request: one POST to the pinned URL, a fresh nonce each time, no redirect, no cache', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const service = {
      ...answering('active'),
      fetch: (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return answering('active').fetch?.(url, init) ?? Promise.resolve(Response.error());
      },
    };
    await confirmLicense(PRO, service);
    await confirmLicense({ ...PRO, seatId: 'SEAT-8F3K2M' }, service);
    assert.deepEqual(
      seen.map(({ url }) => url),
      [STATUS_URL, STATUS_URL],
    );
    assert.equal(STATUS_URL, 'https://www.illicomedia.com/api/v1/license/status');
    const [first, second] = seen.map(({ init }) => JSON.parse(String(init.body)));
    assert.deepEqual(Object.keys(first).sort(), ['license_id', 'nonce', 'server_version']);
    assert.equal(first.license_id, PRO.licenseId);
    assert.equal(first.server_version, SERVER_VERSION);
    assert.match(first.nonce, /^[A-Za-z0-9_-]{43}$/u);
    assert.notEqual(first.nonce, second.nonce);
    assert.equal(second.seat_id, 'SEAT-8F3K2M');
    for (const { init } of seen) {
      assert.equal(init.method, 'POST');
      assert.equal(init.redirect, 'error');
      assert.equal(init.cache, 'no-store');
      assert.ok(init.signal instanceof AbortSignal);
    }
  });

  test('forged, replayed or mismatched answers unlock nothing', async () => {
    const other = crypto.generateKeyPairSync('ed25519').privateKey;
    const cases: Record<string, ReturnType<typeof fakeStatus>> = {
      'signed by another key': fakeStatus((request) =>
        Response.json(signStatus({ ...request, status: 'active', checked_at: CHECKED_AT }, other)),
      ),
      'a key id this build does not trust': answering('active', (f) => ({ ...f, key_id: 'other' })),
      'altered after signing': fakeStatus((request) =>
        Response.json({
          ...signStatus({ ...request, status: 'suspended', checked_at: CHECKED_AT }),
          status: 'active',
        }),
      ),
      'replayed (another nonce)': answering('active', (f) => ({ ...f, nonce: 'A'.repeat(43) })),
      'for another license': answering('active', (f) => ({ ...f, license_id: 'lic_other' })),
      'for a seat the call did not name': answering('active', (f) => ({ ...f, seat_id: 'SEAT-X' })),
      'an unknown status': answering('valid'),
      'no signature': fakeStatus((request) =>
        Response.json({
          ...request,
          status: 'active',
          checked_at: CHECKED_AT,
          key_id: 'test-status-1',
        }),
      ),
      'an extra field': answering('active', (f) => ({ ...f, tier: 'enterprise' })),
    };
    for (const [label, service] of Object.entries(cases)) {
      const result = await confirmLicense(PRO, service);
      assert.equal(result.tier, 'free', label);
      assert.match(result.message, /could not be confirmed by the license service/u, label);
    }
    const nonString = raw(() => Response.json({ status: 'active', nonce: 1 }));
    assert.equal((await confirmLicense(PRO, nonString)).tier, 'free');
  });

  test('every network failure is the free tier for that call (fail closed)', async () => {
    const huge = `{"status":"active","pad":"${'x'.repeat(5000)}"}`;
    const failures: Record<string, ReturnType<typeof fakeStatus>> = {
      'connection refused': raw(() => Promise.reject(new TypeError('fetch failed'))),
      timeout: raw(() => Promise.reject(new DOMException('timed out', 'TimeoutError'))),
      'HTTP 503': raw(() => new Response('{}', { status: 503 })),
      'HTTP 500': raw(() => new Response('oops', { status: 500 })),
      'HTTP 429': raw(() => new Response('', { status: 429 })),
      'a redirect': raw(() => Promise.reject(new TypeError('unexpected redirect'))),
      'not JSON': raw(() => new Response('<html>', { status: 200 })),
      'a JSON list': raw(() => Response.json([])),
      'over 4 KiB': raw(() => new Response(huge, { status: 200 })),
      'an empty body': raw(() => new Response(null, { status: 200 })),
    };
    for (const [label, service] of Object.entries(failures)) {
      const result = await confirmLicense(PRO, service);
      assert.equal(result.valid, false, label);
      assert.equal(result.tier, 'free', label);
      assert.match(result.message, /Free tier active for this call/u, label);
    }
    assert.match((await confirmLicense(PRO, failures['HTTP 429'])).message, /too many checks/u);
    assert.match(
      (await confirmLicense(PRO, failures['over 4 KiB'])).message,
      /exceeds 4096 bytes/u,
    );
  });

  test('without the status keys of the build, nothing is trusted', async () => {
    const { fetch } = answering('active');
    const result = await confirmLicense(PRO, { fetch });
    assert.equal(result.tier, 'free');
    assert.match(result.message, /not signed by a status key this build trusts/u);
  });

  test('by default the global fetch is used, and only the status keys of the build are trusted', async () => {
    const original = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (url) => {
      urls.push(String(url));
      return Promise.resolve(new Response('', { status: 503 }));
    };
    try {
      const result = await confirmLicense(PRO);
      assert.equal(result.tier, 'free');
      assert.match(result.message, /HTTP 503/u);
    } finally {
      globalThis.fetch = original;
    }
    assert.deepEqual(urls, [STATUS_URL]);
  });

  test('an answer without key_id, or a license without id, unlocks nothing', async () => {
    const noKeyId = fakeStatus((request) => {
      const { key_id: _keyId, ...rest } = signStatus({
        ...request,
        status: 'active',
        checked_at: CHECKED_AT,
      });
      return Response.json(rest);
    });
    assert.equal((await confirmLicense(PRO, noKeyId)).tier, 'free');
    const requests: Record<string, string>[] = [];
    const refusing = fakeStatus(() => new Response('{}', { status: 400 }), requests);
    const { licenseId: _id, ...anonymous } = PRO;
    assert.equal((await confirmLicense(anonymous, refusing)).tier, 'free');
    assert.equal(requests[0]?.license_id, '');
  });

  test('a license revoked on the website is refused on the very next call, with no cache', async () => {
    let status = 'active';
    const requests: Record<string, string>[] = [];
    const service = fakeStatus(
      (request) => Response.json(signStatus({ ...request, status, checked_at: CHECKED_AT })),
      requests,
    );
    const server = new FredoQaMcpServer(signedLicense({ tier: 'enterprise' }), {
      ...TEST_LICENSE_OPTIONS,
      status: service,
    });
    assert.match(await callToolText(server, 'list_skills'), /accessible under ENTERPRISE plan/u);
    status = 'revoked';
    const after = await callToolText(server, 'list_skills');
    assert.match(after, /accessible under FREE plan/u);
    const verify = JSON.parse(await callToolText(server, 'verify_license'));
    assert.match(verify.message, /replaced by a new key/u);
    assert.equal(requests.length, 3, 'one check per call');
  });

  test('a seat file sends its seat id, and the answer must name it', async () => {
    const requests: Record<string, string>[] = [];
    const options = { ...seatOptions(SEAT_NOW), status: fakeStatus(undefined, requests) };
    const server = new FredoQaMcpServer(signLicense(seatBody()), options);
    assert.match(await callToolText(server, 'list_skills'), /accessible under PRO plan/u);
    assert.equal(requests[0]?.seat_id, 'SEAT-8F3K2M');
    assert.equal(requests[0]?.license_id, 'LIC-2026-000123');
  });
});
