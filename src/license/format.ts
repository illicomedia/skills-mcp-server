/**
 * The license file formats this build reads, and the parser that checks what a file says before
 * its signature is verified (license.ts): format 1, one file per licensee (accepted forever, D21,
 * its rules unchanged), and format 2, one seat file per seated member (D35,
 * schemas/qa-license-v2.schema.json). Messages never repeat what a file contains: a caller can
 * name any file.
 */

import { isRealInstant } from '../dates.js';
import type { LicenseDocument } from './format.types.js';

const BYTE_ORDER_MARK = /^\uFEFF/u;

/** Format 1's instants: an ISO-8601 UTC shape that Date.parse reads (kept as published, D21). */
const V1_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

/** An opaque id of a seat file: it ends up in comments and files, so no space, markup or break. */
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u;

/** A release version, x.y.z, without a pre-release or a leading zero. */
const RELEASE_VERSION = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;

/** License file format version 1 (see LICENSE_SCHEMA_URL). */
const LICENSE_SCHEMA_VERSION = 1;
const LICENSE_SCHEMA_URL = 'https://www.illicomedia.com/schemas/qa-license-v1.schema.json';

/** License file format version 2, the seat file (see SEAT_SCHEMA_URL). */
const SEAT_SCHEMA_VERSION = 2;
const SEAT_SCHEMA_URL = 'https://www.illicomedia.com/schemas/qa-license-v2.schema.json';

type Fields = Readonly<Record<string, unknown>>;

/** What a format requires: its schema URL, its fields by kind, and its own last rule. */
interface Format {
  readonly url: string;
  /** Required non-empty strings. */
  readonly strings: readonly string[];
  /** Strings that must be instants, in the format's own sense. */
  readonly instants: readonly string[];
  readonly isInstant: (value: string) => boolean;
  /** Strings that must be opaque identifiers. */
  readonly identifiers: readonly string[];
  /** Other allowed fields, checked by `tier` or `last`. */
  readonly others: readonly string[];
  /** The format's own rule, checked last; null when it holds. */
  readonly last: (record: Fields) => string | null;
}

const SIGNED = ['issued_at', 'updates_until', 'key_id', 'signature'] as const;

/** Optional update hints a seat file may carry (roadmap R4), signed like every other field. */
const UPDATE_HINTS = ['server_latest', 'server_minimum'] as const;

const V1: Format = {
  url: LICENSE_SCHEMA_URL,
  strings: ['license_id', 'licensee', 'contact', ...SIGNED],
  instants: ['issued_at', 'updates_until'],
  isInstant: (value) => V1_INSTANT.test(value) && !Number.isNaN(Date.parse(value)),
  identifiers: [],
  others: ['tier', 'seats', 'binding'],
  last: (record) => {
    if (!Number.isInteger(record.seats) || (record.seats as number) < 1) {
      return 'license seats must be a positive integer';
    }
    const { binding } = record;
    const kind =
      binding !== null && typeof binding === 'object' && !Array.isArray(binding)
        ? (binding as { kind?: unknown }).kind
        : undefined;
    return kind === 'none' ? null : "license binding kind must be 'none' in this build";
  },
};

const V2: Format = {
  url: SEAT_SCHEMA_URL,
  strings: ['license_id', 'org_id', 'team_id', 'seat_id', 'valid_until', ...SIGNED],
  instants: ['issued_at', 'valid_until', 'updates_until'],
  isInstant: isRealInstant,
  identifiers: ['license_id', 'org_id', 'team_id', 'seat_id'],
  others: ['tier', ...UPDATE_HINTS],
  last: (record) => {
    const bad = UPDATE_HINTS.find(
      (field) =>
        Object.hasOwn(record, field) &&
        !(typeof record[field] === 'string' && RELEASE_VERSION.test(record[field])),
    );
    return bad === undefined ? null : `license field '${bad}' must be a release version x.y.z`;
  },
};

/** The formats by schema_version, in a Map: no inherited name is ever a format. */
const FORMATS: ReadonlyMap<unknown, Format> = new Map([
  [LICENSE_SCHEMA_VERSION, V1],
  [SEAT_SCHEMA_VERSION, V2],
]);

const NEWEST = SEAT_SCHEMA_VERSION;

/** The license text as a JSON object, or why it is not one. */
function parseJsonObject(text: string): Fields | string {
  let data: unknown;
  try {
    // One leading byte order mark (saved by some Windows editors) is not part of the JSON; the
    // signature covers the parsed content, so dropping it cannot change what is verified.
    data = JSON.parse(text.replace(BYTE_ORDER_MARK, ''));
  } catch {
    return 'license file is not valid JSON';
  }
  return data !== null && typeof data === 'object' && !Array.isArray(data)
    ? (data as Fields)
    : 'license file must contain a JSON object';
}

/** The declared format, or why it cannot be read. */
function formatOf(record: Fields): Format | string {
  const version = record.schema_version;
  const format = FORMATS.get(version);
  if (format !== undefined) {
    return format;
  }
  return Number.isInteger(version) && (version as number) > NEWEST
    ? 'license format requires a newer MCP server (this build reads versions 1 and 2); update the MCP server'
    : 'license schema_version must be 1 or 2';
}

/** What is wrong with the declared schema URL and the field names, or null. */
function shapeProblem(record: Fields, format: Format): string | null {
  if (record.$schema !== undefined && record.$schema !== format.url) {
    return `license $schema must be ${format.url}`;
  }
  const allowed = new Set(['schema_version', '$schema', ...format.strings, ...format.others]);
  return Object.keys(record).some((key) => !allowed.has(key))
    ? 'license contains a field that is not supported'
    : null;
}

/** What is wrong with the values, checked in a fixed order, or null. */
function valueProblem(record: Fields, format: Format): string | null {
  const missing = format.strings.find(
    (field) => typeof record[field] !== 'string' || record[field].length === 0,
  );
  if (missing !== undefined) {
    return `license field '${missing}' must be a non-empty string`;
  }
  const badId = format.identifiers.find((field) => !IDENTIFIER.test(record[field] as string));
  if (badId !== undefined) {
    return `license field '${badId}' must be an identifier (letters, digits, '-', '_')`;
  }
  if (record.tier !== 'pro' && record.tier !== 'enterprise') {
    return "license tier must be 'pro' or 'enterprise'";
  }
  const badInstant = format.instants.find((field) => !format.isInstant(record[field] as string));
  if (badInstant !== undefined) {
    return `license field '${badInstant}' must be an ISO-8601 UTC timestamp`;
  }
  return format.last(record);
}

/** The license document, or the first problem found, checked in a fixed order. */
function parseLicense(text: string): LicenseDocument | string {
  const record = parseJsonObject(text);
  if (typeof record === 'string') {
    return record;
  }
  const format = formatOf(record);
  if (typeof format === 'string') {
    return format;
  }
  const problem = shapeProblem(record, format) ?? valueProblem(record, format);
  // Every field is checked, and none is outside the format: the record is the document.
  return problem ?? (record as unknown as LicenseDocument);
}

export {
  LICENSE_SCHEMA_URL,
  LICENSE_SCHEMA_VERSION,
  parseLicense,
  SEAT_SCHEMA_URL,
  SEAT_SCHEMA_VERSION,
};
