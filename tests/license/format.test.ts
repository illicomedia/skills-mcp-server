import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { parseLicense, SEAT_SCHEMA_URL } from '../../dist/license/format.js';
import { licenseBody, seatBody } from '../helpers/license-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';

/** A well-formed base64 signature: its value plays no part in parsing. */
const SIGNATURE = 'AAAA';

/** A seat file's text: the spec example with `overrides`, a field removed when set to undefined. */
function seat(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return JSON.parse(JSON.stringify({ ...seatBody({ signature: SIGNATURE }), ...overrides }));
}

/** The parser's problem with `record`, or null when it reads it as a document. */
function problemOf(record: unknown): string | null {
  const parsed = parseLicense(JSON.stringify(record));
  return typeof parsed === 'string' ? parsed : null;
}

const SCHEMA = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'schemas', 'qa-license-v2.schema.json'), 'utf8'),
);

describe('license › format', () => {
  test('the published v2 schema is the one the server names, unchanged in shape', () => {
    assert.equal(SCHEMA.$id, SEAT_SCHEMA_URL);
    assert.equal(SCHEMA.properties.$schema.const, SEAT_SCHEMA_URL);
    assert.equal(SCHEMA.additionalProperties, false);
  });

  test('a seat file with every field, and with the optional hints, is read as a document', () => {
    assert.equal(problemOf(seat()), null);
    assert.equal(problemOf(seat({ server_latest: '4.0.0', server_minimum: '3.2.1' })), null);
    assert.equal(problemOf(seat({ $schema: undefined })), null, '$schema is optional');
    const withBom = `\uFEFF${JSON.stringify(seat())}`;
    assert.equal(typeof parseLicense(withBom), 'object', 'a leading byte order mark is dropped');
  });

  test('every required field: missing, empty or of another type is refused', () => {
    const required = [
      'license_id',
      'org_id',
      'team_id',
      'seat_id',
      'valid_until',
      'issued_at',
      'updates_until',
      'key_id',
      'signature',
    ];
    for (const field of required) {
      for (const value of [undefined, '', 5, null, true, [], {}]) {
        const problem = problemOf(seat({ [field]: value }));
        assert.ok(problem?.includes(`'${field}'`), `${field} = ${JSON.stringify(value)}`);
      }
    }
    for (const tier of [undefined, 'free', 'Pro', '', 2]) {
      assert.match(problemOf(seat({ tier })) ?? '', /tier must be/u, String(tier));
    }
  });

  test('ids are opaque: 64 letters, digits, - or _, starting with a letter or digit', () => {
    assert.equal(problemOf(seat({ seat_id: `S${'x'.repeat(63)}` })), null, '64 characters');
    for (const id of [
      `S${'x'.repeat(64)}`,
      '-SEAT',
      '_SEAT',
      'SEAT 1',
      'SEAT\n1',
      'SEAT<b>',
      'SÉAT',
      'SEAT/1',
      'SEAT.1',
    ]) {
      assert.match(problemOf(seat({ seat_id: id })) ?? '', /'seat_id' must be an identifier/u, id);
    }
  });

  test('instants must be real UTC instants: no impossible day, no offset, no date alone', () => {
    for (const instant of [
      '2026-02-30T09:30:00Z',
      '2026-11-20T24:00:00Z',
      '2026-11-20T09:30:00+01:00',
      '2026-11-20',
      '20 Nov 2026',
    ]) {
      const problem = problemOf(seat({ valid_until: instant }));
      assert.match(problem ?? '', /'valid_until' must be an ISO-8601 UTC timestamp/u, instant);
    }
    assert.equal(problemOf(seat({ valid_until: '2026-12-20T09:30:00.250Z' })), null);
  });

  test('format 1 keeps its published rules unchanged (D21)', () => {
    // A format 1 file with an impossible day was accepted before 4.0.0, and still is.
    const v1 = { ...licenseBody({ issued_at: '2026-02-30T00:00:00Z' }), signature: SIGNATURE };
    assert.equal(problemOf(v1), null);
  });

  test("the formats do not mix: one format's fields or schema URL in the other are refused", () => {
    const notSupported = /field that is not supported/u;
    assert.match(problemOf(seat({ licensee: 'Example Ltd' })) ?? '', notSupported);
    assert.match(problemOf(seat({ seats: 3 })) ?? '', notSupported);
    const v1 = { ...licenseBody(), signature: SIGNATURE };
    assert.match(problemOf({ ...v1, seat_id: 'SEAT-1' }) ?? '', notSupported);
    assert.match(problemOf({ ...v1, valid_until: '2026-12-20T09:30:00Z' }) ?? '', notSupported);
    assert.match(
      problemOf(
        seat({ $schema: 'https://www.illicomedia.com/schemas/qa-license-v1.schema.json' }),
      ) ?? '',
      /\$schema must be https:\/\/www\.illicomedia\.com\/schemas\/qa-license-v2/u,
    );
  });

  test('the format version: 1 and 2 are read; a newer one asks for a newer server', () => {
    assert.match(problemOf(seat({ schema_version: 3 })) ?? '', /requires a newer MCP server/u);
    for (const version of ['2', 2.5, 0, -1, null, undefined]) {
      assert.match(
        problemOf(seat({ schema_version: version })) ?? '',
        /schema_version must be 1 or 2/u,
        String(version),
      );
    }
  });

  test('update hints are release versions x.y.z, nothing else', () => {
    for (const hint of ['1.2', '01.2.3', '1.2.3-rc.1', 'v1.2.3', ' 1.2.3', 123, null, '']) {
      for (const field of ['server_latest', 'server_minimum']) {
        assert.match(
          problemOf(seat({ [field]: hint })) ?? '',
          new RegExp(`'${field}' must be a release version`, 'u'),
          `${field} = ${JSON.stringify(hint)}`,
        );
      }
    }
  });

  test('the parser and the published schema agree on every shape the schema can express', () => {
    // The schema cannot express the signature, the 92-day cap, the clock or a real calendar day:
    // those cases are not in this list.
    const validate = new Ajv2020({ strict: true }).compile(SCHEMA);
    const cases: Record<string, unknown>[] = [
      seat(),
      seat({ $schema: undefined }),
      seat({ server_latest: '4.0.0' }),
      seat({ server_minimum: '1.2' }),
      seat({ licensee: 'x' }),
      seat({ seat_id: undefined }),
      seat({ seat_id: '' }),
      seat({ seat_id: '-x' }),
      seat({ org_id: `O${'x'.repeat(64)}` }),
      seat({ tier: 'free' }),
      seat({ schema_version: 1 }),
      seat({ valid_until: '2026-11-20' }),
      seat({ key_id: '' }),
      seat({ $schema: 'https://example.invalid/x.json' }),
    ];
    for (const record of cases) {
      const label = JSON.stringify(record).slice(0, 120);
      assert.equal(validate(record), problemOf(record) === null, label);
    }
  });
});
