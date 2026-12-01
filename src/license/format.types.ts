/**
 * The signed license documents this build reads, after parseLicense accepts the file: format 1
 * (one file per licensee, accepted forever: D21) and format 2 (one seat file per seated member,
 * D35).
 */

/** What both formats hold. */
interface SignedFields {
  $schema?: string;
  license_id: string;
  tier: 'pro' | 'enterprise';
  issued_at: string;
  updates_until: string;
  key_id: string;
  signature: string;
}

/** Format 1: a licensee, valid for the releases up to updates_until (no clock involved). */
export interface LicenseV1 extends SignedFields {
  schema_version: 1;
  licensee: string;
  contact: string;
  seats: number;
  binding: { kind: string };
}

/**
 * Format 2, the seat file: opaque ids only (no name, email or device), valid from issued_at to
 * valid_until by the local clock, with optional release hints signed by the website.
 */
export interface SeatLicense extends SignedFields {
  schema_version: 2;
  org_id: string;
  team_id: string;
  seat_id: string;
  valid_until: string;
  server_latest?: string;
  server_minimum?: string;
}

/** A paid license file's fields, once its format and values have passed. */
export type LicenseDocument = LicenseV1 | SeatLicense;
