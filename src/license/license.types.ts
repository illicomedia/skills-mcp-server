/**
 * Contracts for license validation results and validator options
 * (returned by validateLicense in license.ts).
 */

import type { TrustAnchors } from './keys.js';

/** How the tier was established: a verified signature, or free-tier fallback. */
export type LicenseKeyType = 'none' | 'signed';

/** @public Unlocked skill tier for this build (mirrors SkillTier; kept local to avoid import cycles). */
export type LicenseTier = 'free' | 'pro' | 'enterprise';

/**
 * What validateLicense decided for this build: the unlocked tier, identity fields when signed,
 * and a message safe to show (path oracles stay generic for caller-supplied paths).
 */
export interface LicenseValidationResult {
  valid: boolean;
  tier: LicenseTier;
  keyType: LicenseKeyType;
  customerName?: string;
  licenseId?: string;
  /** Last release date covered by the license (version retention), ISO-8601 UTC. */
  updatesUntil?: string;
  /** True when this build was released after `updatesUntil`. */
  isExpired: boolean;
  fallbackMode: boolean;
  message: string;
}

/** Overrides for tests and embedded builds: the trust anchors, and where licenses are looked for. */
export interface LicenseOptions {
  /** The keys and release date licenses are checked against (TrustAnchors.load); the shipped ones by default. */
  trust?: TrustAnchors;
  homeDir?: string;
  projectRoot?: string;
}
