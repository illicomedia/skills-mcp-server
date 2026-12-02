import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import {
  SEAT_NOW,
  seatBody,
  seatOptions,
  signedSeat,
  signLicense,
} from '../helpers/license-fixture.ts';

const DAY_MS = 86_400_000;
const ISSUED = Date.parse('2026-11-20T09:30:00Z');
const VALID_UNTIL = Date.parse('2026-12-20T09:30:00Z');

/** An ISO instant `ms` milliseconds after the epoch. */
const iso = (ms: number): string => new Date(ms).toISOString();

/** The verdict on the default seat file, at `now`. */
const at = (now: number) => validateLicense(signedSeat(), seatOptions(now));

describe('license › seat', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-seat-'));
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('a current seat unlocks its tier and names the seat and organization, never a person', () => {
    const pro = validateLicense(signedSeat(), seatOptions());
    assert.equal(pro.valid, true);
    assert.equal(pro.tier, 'pro');
    assert.equal(pro.keyType, 'signed');
    assert.equal(pro.customerName, 'ORG-4H7D9Q');
    assert.equal(pro.licenseId, 'LIC-2026-000123');
    assert.equal(pro.seatId, 'SEAT-8F3K2M');
    assert.equal(pro.validUntil, '2026-12-20T09:30:00Z');
    assert.equal(pro.updatesUntil, '2027-11-20T00:00:00Z');
    assert.equal(
      pro.message,
      'Signed pro seat SEAT-8F3K2M of organization ORG-4H7D9Q verified, valid until 2026-12-20T09:30:00Z. Pro skills unlocked.',
    );
    const enterprise = validateLicense(signedSeat({ tier: 'enterprise' }), seatOptions());
    assert.equal(enterprise.tier, 'enterprise');
    assert.match(enterprise.message, /Pro and Enterprise skills unlocked/u);
  });

  test('valid through its last millisecond; expired one millisecond later, saying how to renew', () => {
    assert.equal(at(VALID_UNTIL).valid, true);
    const expired = at(VALID_UNTIL + 1);
    assert.equal(expired.valid, false);
    assert.equal(expired.tier, 'free');
    assert.equal(expired.seatInactive, true);
    assert.equal(expired.isExpired, false, 'a seat that lapsed is not an updates matter');
    assert.equal(expired.keyType, 'signed');
    assert.equal(
      expired.message,
      "Your seat file (seat SEAT-8F3K2M, license LIC-2026-000123) expired on 2026-12-20T09:30:00Z. Free tier active. Download a fresh one from your organization's account: https://www.illicomedia.com/qa-skills/pricing",
    );
    assert.equal(at(VALID_UNTIL + 365 * DAY_MS).seatInactive, true, 'long expired');
  });

  test('a seat from the future: a clock 5 minutes behind is tolerated, not one millisecond more', () => {
    assert.equal(at(ISSUED).valid, true);
    assert.equal(at(ISSUED - 300_000).valid, true);
    const early = at(ISSUED - 300_001);
    assert.equal(early.valid, false);
    assert.equal(early.seatInactive, true);
    assert.match(early.message, /is valid from 2026-11-20T09:30:00Z: check this computer's clock/u);
  });

  test('validity is capped at 92 days, and must not end before it starts', () => {
    const lasting = (ms: number) =>
      validateLicense(signedSeat({ valid_until: iso(ISSUED + ms) }), seatOptions(ISSUED));
    assert.equal(lasting(92 * DAY_MS).valid, true, 'exactly 92 days');
    const tooLong = lasting(92 * DAY_MS + 1);
    assert.equal(tooLong.valid, false);
    assert.equal(tooLong.seatInactive, false, 'a malformed window, not an inactive seat');
    assert.match(tooLong.message, /valid for more than 92 days, which this server refuses/u);
    for (const ms of [0, -1, -DAY_MS]) {
      const backwards = lasting(ms);
      assert.equal(backwards.valid, false, String(ms));
      assert.match(backwards.message, /ends before it starts/u, String(ms));
    }
  });

  test('a current seat covering releases older than this build is the free tier: no retention', () => {
    // The test anchors' build was released on 2026-10-07T00:00:00Z.
    const covered = validateLicense(
      signedSeat({ updates_until: '2026-10-07T00:00:00Z' }),
      seatOptions(),
    );
    assert.equal(covered.valid, true, 'released on the last covered instant');
    const older = validateLicense(
      signedSeat({ updates_until: '2026-10-06T23:59:59Z' }),
      seatOptions(),
    );
    assert.equal(older.valid, false);
    assert.equal(older.isExpired, true);
    assert.equal(older.seatInactive, undefined);
    assert.match(
      older.message,
      /Seat SEAT-8F3K2M of license LIC-2026-000123 covers releases up to/u,
    );
  });

  test('the seat is checked before the release: an expired seat says so, whatever it covers', () => {
    const both = validateLicense(
      signedSeat({ updates_until: '2026-01-01T00:00:00Z' }),
      seatOptions(VALID_UNTIL + 1),
    );
    assert.equal(both.seatInactive, true);
    assert.match(both.message, /expired on/u);
  });

  test('nothing is kept between checks: the same file stops at its end, as the clock moves', () => {
    let now = VALID_UNTIL - 1;
    const options = { ...seatOptions(), now: () => now };
    const file = signedSeat();
    assert.equal(validateLicense(file, options).valid, true);
    now = VALID_UNTIL + 1;
    assert.equal(validateLicense(file, options).valid, false);
  });

  test('every field is signed: a changed value or an added or removed hint breaks the signature', () => {
    const signed = JSON.parse(signedSeat({ server_latest: '4.0.0' })) as Record<string, unknown>;
    const changes: [string, unknown][] = [
      ['license_id', 'LIC-2026-000124'],
      ['org_id', 'ORG-4H7D9R'],
      ['team_id', 'TEAM-2B6C1Y'],
      ['seat_id', 'SEAT-8F3K2N'],
      ['tier', 'enterprise'],
      ['issued_at', '2026-11-20T09:30:01Z'],
      ['valid_until', '2026-12-20T09:30:01Z'],
      ['updates_until', '2027-11-20T00:00:01Z'],
      ['server_latest', '4.0.1'],
      ['$schema', undefined],
    ];
    for (const [field, value] of changes) {
      const tampered = { ...signed, [field]: value };
      const result = validateLicense(JSON.stringify(tampered), seatOptions());
      assert.equal(result.valid, false, field);
      assert.match(result.message, /signature does not match its content/u, field);
    }
    const added = { ...signed, server_minimum: '3.0.0' };
    assert.equal(validateLicense(JSON.stringify(added), seatOptions()).valid, false, 'added');
    const { server_latest: _removed, ...removed } = signed;
    assert.equal(validateLicense(JSON.stringify(removed), seatOptions()).valid, false, 'removed');
    assert.equal(validateLicense(JSON.stringify(signed), seatOptions()).valid, true, 'control');
  });

  test('named by path: a verified seat keeps its reason; anything unverified stays generic', () => {
    const write = (name: string, text: string): string => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, text);
      return file;
    };
    const expired = validateLicense(
      write('expired.json', signedSeat()),
      seatOptions(VALID_UNTIL + 1),
    );
    assert.equal(expired.seatInactive, true);
    assert.match(expired.message, /SEAT-8F3K2M/u);
    // A forged file, past its end and naming ids, must not have them shown back to the caller.
    const forged = { ...JSON.parse(signedSeat()), seat_id: 'SEAT-FORGED1' };
    const unverified = [
      write('forged.json', JSON.stringify(forged)),
      write('unknown-key.json', signLicense(seatBody({ key_id: 'someone-else' }))),
      write('too-long.json', signedSeat({ valid_until: '2027-12-20T09:30:00Z', key_id: 'x' })),
    ];
    for (const file of unverified) {
      const result = validateLicense(file, seatOptions(VALID_UNTIL + 1));
      assert.equal(result.valid, false, file);
      assert.match(result.message, /^License file could not be used/u, file);
      assert.equal(/SEAT-|ORG-|LIC-/u.test(result.message), false, file);
    }
  });

  test('a seat file at the fixed locations is found like a v1 file', () => {
    const home = fs.mkdtempSync(path.join(dir, 'home-'));
    fs.mkdirSync(path.join(home, '.config', 'fredo-qa'), { recursive: true });
    fs.writeFileSync(path.join(home, '.config', 'fredo-qa', 'license.json'), signedSeat());
    const found = validateLicense(undefined, { ...seatOptions(), homeDir: home });
    assert.equal(found.valid, true);
    assert.equal(found.seatId, 'SEAT-8F3K2M');
  });

  test('discovery: a home license that unlocks nothing falls back to the project file (owner, 2026-12-02)', () => {
    const home = fs.mkdtempSync(path.join(dir, 'home-'));
    const project = fs.mkdtempSync(path.join(dir, 'project-'));
    fs.mkdirSync(path.join(home, '.config', 'fredo-qa'), { recursive: true });
    fs.writeFileSync(path.join(home, '.config', 'fredo-qa', 'license.json'), signedSeat());
    const current = signedSeat({
      issued_at: iso(VALID_UNTIL),
      valid_until: iso(VALID_UNTIL + 30 * DAY_MS),
    });
    fs.writeFileSync(path.join(project, '.qa-license.json'), current);
    const options = { ...seatOptions(VALID_UNTIL + 1), homeDir: home, projectRoot: project };
    const found = validateLicense(undefined, options);
    assert.equal(found.valid, true, 'the current project file');
    assert.equal(found.validUntil, iso(VALID_UNTIL + 30 * DAY_MS));
    // Neither unlocks: the home file, found first, says why.
    fs.rmSync(path.join(project, '.qa-license.json'));
    fs.writeFileSync(path.join(project, '.qa-license.json'), '{"not":"a license"}');
    const neither = validateLicense(undefined, options);
    assert.equal(neither.seatInactive, true);
    assert.match(neither.message, /expired on 2026-12-20/u);
    // A current home license is used as before, whatever the project holds.
    const atHome = validateLicense(undefined, { ...options, now: () => SEAT_NOW });
    assert.equal(atHome.validUntil, '2026-12-20T09:30:00Z');
  });

  test('installed copies name the seat: in the mark and the LICENSE, never a person', async () => {
    const { ProvenanceWatermark } = await import('../../dist/license/watermark.js');
    const { installedLicense, publishedLicenseOf } = await import(
      '../../dist/license/templates.js'
    );
    const seat = validateLicense(signedSeat(), seatOptions());
    const marked = ProvenanceWatermark.forLicense(seat, 'qa-security').applyTo('# rules\n');
    assert.match(marked, /License=LIC-2026-000123\/SEAT-8F3K2M; Skill=qa-security;/u);
    assert.equal(ProvenanceWatermark.removeFrom(marked), '# rules\n', 'still removed');
    const meta = { id: 'qa-security', tier: 'pro' } as never;
    const license = installedLicense(meta, seat, 'Terms\n');
    assert.match(license, /Organization: ORG-4H7D9Q; Seat: SEAT-8F3K2M/u);
    assert.equal(license.includes('Licensee:'), false);
    assert.equal(publishedLicenseOf(license), 'Terms\n');
  });
});
