/**
 * The signed license document shape (schema v1), after parseLicense accepts the file.
 */

/** Binding kinds this build understands (more kinds may exist in future schema versions). */
interface LicenseBinding {
  kind: string;
}

/** A paid license file's fields, once format and value checks have passed. */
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
  binding: LicenseBinding;
  key_id: string;
  signature: string;
}
