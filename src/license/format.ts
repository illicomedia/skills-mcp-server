/**
 * The license file format, version 1: its schema, and the parser that checks what a file says
 * before its signature is verified (license.ts).
 */

const BYTE_ORDER_MARK = /^\uFEFF/u;

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

const STRING_FIELDS = [
  'license_id',
  'licensee',
  'contact',
  'issued_at',
  'updates_until',
  'key_id',
  'signature',
] as const;

const ALLOWED_FIELDS = new Set<string>([
  ...STRING_FIELDS,
  'tier',
  'seats',
  'binding',
  'schema_version',
  '$schema',
]);

/** The license text as a JSON object, or why it is not one. */
function parseJsonObject(text: string): Record<string, unknown> | string {
  let data: unknown;
  try {
    // One leading byte order mark (saved by some Windows editors) is not part of the JSON; the
    // signature covers the parsed content, so dropping it cannot change what is verified.
    data = JSON.parse(text.replace(BYTE_ORDER_MARK, ''));
  } catch {
    return 'license file is not valid JSON';
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return 'license file must contain a JSON object';
  }
  return data as Record<string, unknown>;
}

/** What is wrong with the declared format and the field names, or null. */
function formatProblem(record: Record<string, unknown>): string | null {
  const version = record.schema_version;
  if (version !== LICENSE_SCHEMA_VERSION) {
    return Number.isInteger(version) && (version as number) > LICENSE_SCHEMA_VERSION
      ? `license format requires a newer MCP server (this build reads version ${LICENSE_SCHEMA_VERSION}); update the MCP server`
      : `license schema_version must be ${LICENSE_SCHEMA_VERSION}`;
  }
  if (record.$schema !== undefined && record.$schema !== LICENSE_SCHEMA_URL) {
    return `license $schema must be ${LICENSE_SCHEMA_URL}`;
  }
  // Messages never repeat what the file contains: the path can be any file the caller names.
  return Object.keys(record).some((key) => !ALLOWED_FIELDS.has(key))
    ? 'license contains a field that is not supported'
    : null;
}

/** What is wrong with the license's values, or null. */
function valueProblem(record: Record<string, unknown>): string | null {
  const missing = STRING_FIELDS.find(
    (field) => typeof record[field] !== 'string' || (record[field] as string).length === 0,
  );
  if (missing) {
    return `license field '${missing}' must be a non-empty string`;
  }
  if (record.tier !== 'pro' && record.tier !== 'enterprise') {
    return "license tier must be 'pro' or 'enterprise'";
  }
  if (!Number.isInteger(record.seats) || (record.seats as number) < 1) {
    return 'license seats must be a positive integer';
  }
  const badTime = (['issued_at', 'updates_until'] as const).find((field) => {
    const value = record[field] as string;
    return !ISO_INSTANT.test(value) || Number.isNaN(Date.parse(value));
  });
  if (badTime) {
    return `license field '${badTime}' must be an ISO-8601 UTC timestamp`;
  }
  const binding = record.binding as Record<string, unknown> | undefined;
  return !binding || typeof binding !== 'object' || binding.kind !== 'none'
    ? "license binding kind must be 'none' in this build"
    : null;
}

/** License file format version understood by this build (see LICENSE_SCHEMA_URL). */
export const LICENSE_SCHEMA_VERSION = 1;

export const LICENSE_SCHEMA_URL = 'https://www.illicomedia.com/schemas/qa-license-v1.schema.json';

export interface LicenseDocument {
  $schema?: string;
  schema_version: number;
  license_id: string;
  licensee: string;
  contact: string;
  tier: 'pro' | 'enterprise';
  seats: number;
  issued_at: string;
  updates_until: string;
  binding: { kind: string };
  key_id: string;
  signature: string;
}

/** The license document, or the first problem found, checked in a fixed order. */
export function parseLicense(text: string): LicenseDocument | string {
  const record = parseJsonObject(text);
  if (typeof record === 'string') {
    return record;
  }
  return formatProblem(record) ?? valueProblem(record) ?? (record as unknown as LicenseDocument);
}
