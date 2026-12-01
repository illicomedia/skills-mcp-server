import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { RELEASE_DATE } from '../../dist/license/trust.js';
import { ToolExecutor } from '../../dist/server/executor.js';
import { SEAT_NOW, seatOptions, signedLicense, signedSeat } from '../helpers/license-fixture.ts';
import { testSession } from '../helpers/mcp-fixture.ts';

const VALID_UNTIL = Date.parse('2026-12-20T09:30:00Z');

/** verify_license on `key`, checked at `now`. */
function verify(key: string, now = SEAT_NOW): Record<string, unknown> {
  const session = { ...testSession(), licenseOptions: seatOptions(now) };
  return ToolExecutor.execute('verify_license', { license_key: key }, session) as Record<
    string,
    unknown
  >;
}

describe('server › tool-verify-license', () => {
  test('an active seat: its organization as customer, its seat and validity, no person', () => {
    const seat = verify(signedSeat());
    assert.equal(seat.status, 'ACTIVE');
    assert.equal(seat.tier, 'PRO');
    assert.equal(seat.customer, 'ORG-4H7D9Q');
    assert.equal(seat.licenseId, 'LIC-2026-000123');
    assert.equal(seat.seatId, 'SEAT-8F3K2M');
    assert.equal(seat.validUntil, '2026-12-20T09:30:00Z');
    assert.equal(seat.updatesUntil, '2027-11-20T00:00:00Z');
    assert.equal(seat.fallbackMode, false);
  });

  test('a lapsed or early seat is SEAT_INACTIVE; ended updates are UPDATES_ENDED', () => {
    assert.equal(verify(signedSeat(), VALID_UNTIL + 1).status, 'SEAT_INACTIVE');
    assert.equal(verify(signedSeat(), Date.parse('2026-11-01T00:00:00Z')).status, 'SEAT_INACTIVE');
    const ended = verify(signedSeat({ updates_until: '2026-01-01T00:00:00Z' }));
    assert.equal(ended.status, 'UPDATES_ENDED');
    assert.equal(verify(signedSeat({ valid_until: '2027-12-20T09:30:00Z' })).status, 'FREE_TIER');
  });

  test('a format 1 license has no seat: seatId and validUntil are null', () => {
    const v1 = verify(signedLicense());
    assert.equal(v1.status, 'ACTIVE');
    assert.equal(v1.customer, 'Example Licensee Ltd');
    assert.equal(v1.seatId, null);
    assert.equal(v1.validUntil, null);
  });

  test('hints signed into a seat file: a newer release is advised, below the minimum first', () => {
    const latest = verify(signedSeat({ server_latest: '99.0.0' }));
    assert.match(String(latest.updateAdvice), /^Update available: 99\.0\.0 \(this build is /u);
    const minimum = verify(signedSeat({ server_latest: '99.0.0', server_minimum: '98.0.0' }));
    assert.match(String(minimum.updateAdvice), /below the minimum supported version 98\.0\.0/u);
    // An inactive seat's hints were still signed by the website: they still inform.
    const lapsed = verify(signedSeat({ server_latest: '99.0.0' }), VALID_UNTIL + 1);
    assert.match(String(lapsed.updateAdvice), /^Update available: 99\.0\.0/u);
  });

  test('without hints, a build within 90 days of its release gives no advice', () => {
    const answer = verify(signedSeat());
    const age = Date.now() - Date.parse(RELEASE_DATE);
    assert.equal('updateAdvice' in answer, age > 90 * 86_400_000);
  });
});
