/**
 * Contracts for license validation results and validator options
 * (returned by validateLicense in license.ts).
 */

import type { SkillTier } from '../skills/catalog.types.js';
import type { TrustAnchors } from './keys.js';
import type { StatusCheckOptions } from './status.js';

/** How the tier was established: a verified signature, or free-tier fallback. */
type LicenseKeyType = 'none' | 'signed';

/**
 * What validateLicense decided for this build: the unlocked tier, identity fields when signed,
 * and a message safe to show (path oracles stay generic for caller-supplied paths).
 */
export interface LicenseValidationResult {
  valid: boolean;
  tier: SkillTier;
  keyType: LicenseKeyType;
  customerName?: string;
  licenseId?: string;
  /** Last release date covered by the license (version retention), ISO-8601 UTC. */
  updatesUntil?: string;
  /** A seat file's seat id (format 2). */
  seatId?: string;
  /** A seat file's last valid instant, ISO-8601 UTC (format 2). */
  validUntil?: string;
  /** The newest server release when the seat file was issued, signed by the website (format 2). */
  serverLatest?: string;
  /** The oldest server release still supported, signed by the website (format 2). */
  serverMinimum?: string;
  /** True when this build was released after `updatesUntil`. */
  isExpired: boolean;
  /** True for a verified seat file outside its validity window: expired, or not valid yet. */
  seatInactive?: boolean;
  fallbackMode: boolean;
  message: string;
}

/** Overrides for tests and embedded builds: the trust anchors, and where licenses are looked for. */
export interface LicenseOptions {
  /** The keys and release date licenses are checked against (TrustAnchors.of); the shipped ones by default. */
  trust?: TrustAnchors;
  homeDir?: string;
  projectRoot?: string;
  /** The clock seat files are checked against, in milliseconds since the epoch: Date.now by default. */
  now?: () => number;
  /** How a paid license is confirmed with the website (D42): the real service by default. */
  status?: StatusCheckOptions;
}
