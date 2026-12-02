/**
 * The LICENSE install_skill writes: the one the skill was published with, byte for byte, never a
 * text of the server's own (owner rule, 2026-11-13; a server copy could misstate the terms, as B8
 * and B9 did). A paid skill gets activation lines after it: who the copy is licensed to, under
 * which license, and until when.
 */

import type { SkillMetadata } from '../skills/catalog.types.js';
import type { LicenseValidationResult } from './license.types.js';

/** What install_skill writes between a paid skill's published LICENSE and its activation lines. */
const LICENSE_ACTIVATION_SEPARATOR = '\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n';

/**
 * Who the installed copy is licensed to, under which license, until when. A seat file names its
 * organization and seat by their opaque ids, never a person. (Open point for the owner and a
 * lawyer: the per-seat wording of the terms themselves, spec license-v2-seats §6.1.)
 */
function activationLines(meta: SkillMetadata, license: LicenseValidationResult): string {
  const holder =
    license.seatId === undefined
      ? `Licensee: ${license.customerName || 'Licensed Organization'}`
      : `Organization: ${license.customerName}; Seat: ${license.seatId}`;
  return [
    holder,
    `License Tier: ${meta.tier.toUpperCase()}`,
    `License: ${license.licenseId || 'unknown'} (Ed25519 signature verified)`,
    `Updates Until: ${license.updatesUntil || 'unknown'}`,
    'Authorized by: Frédéric Charles Viallet (www.illicomedia.com/qa-skills/)',
  ].join('\n');
}

/** The LICENSE to install: the published one as is, and for a paid skill its activation lines. */
function installedLicense(
  meta: SkillMetadata,
  license: LicenseValidationResult,
  published: string,
): string {
  return meta.tier === 'free'
    ? published
    : `${published}${LICENSE_ACTIVATION_SEPARATOR}${activationLines(meta, license)}`;
}

/**
 * The published LICENSE inside an installed one: what precedes the activation lines, or the whole
 * text when it has none (a free skill, a download). The inverse of `installedLicense`; the
 * fingerprint of an installed copy is checked on it.
 */
function publishedLicenseOf(installed: string): string {
  const activation = installed.lastIndexOf(LICENSE_ACTIVATION_SEPARATOR);
  return activation === -1 ? installed : installed.slice(0, activation);
}

export { installedLicense, publishedLicenseOf };
