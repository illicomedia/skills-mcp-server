import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { exists, readProjectText } from '../security/path-guard.js';
import type { SkillMetadata } from '../skills/catalog.types.js';
import { readBundledText } from './bundle-file.js';
import type { LicenseValidationResult } from './license.types.js';

const TEMPLATES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');

const ACTIVATION_PLACEHOLDER = '{{ACTIVATION}}';

/** Reject empty bundled templates (exported for unit tests of failure paths). */
function assertNonEmptyTemplate(text: string, fileName: string): string {
  const trimmed = text.trimEnd();
  if (trimmed.length === 0) {
    throw new Error(`license template is empty: ${fileName}`);
  }
  return `${trimmed}\n`;
}

/** Bundled license prose next to this module (copied into dist by postbuild). */
function readTemplate(fileName: string): string {
  return assertNonEmptyTemplate(readBundledText(TEMPLATES_DIR, fileName), fileName);
}

const DEFAULT_MIT_LICENSE = readTemplate('default-mit.md');
const COMMERCIAL_TEMPLATE = readTemplate('commercial.md');

/** Shared licensee / tier / id lines for commercial activation and generated terms. */
function activationFields(meta: SkillMetadata, license: LicenseValidationResult): string {
  return [
    `Licensee: ${license.customerName || 'Licensed Organization'}`,
    `License Tier: ${meta.tier.toUpperCase()}`,
    `License: ${license.licenseId || 'unknown'} (Ed25519 signature verified)`,
    `Updates Until: ${license.updatesUntil || 'unknown'}`,
    'Authorized by: Frédéric Charles Viallet (www.illicomedia.com/qa-skills/)',
  ].join('\n');
}

/** A LICENSE file's text, trimmed, or null when it is missing, empty or unreadable. */
function licenseFileText(file: string): string | null {
  if (!exists(file)) {
    return null;
  }
  try {
    const content = readProjectText(file).trim();
    return content.length > 0 ? content : null;
  } catch {
    // Unreadable: the next candidate decides, or the server's own text.
    return null;
  }
}

/** A paid skill's terms, followed by the activation block of this license. */
function withActivation(
  content: string,
  meta: SkillMetadata,
  license: LicenseValidationResult,
): string {
  return `${content}\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n${activationFields(meta, license)}`;
}

/** Reject commercial templates that omit the activation slot (exported for unit tests). */
function requireActivationPlaceholder(template: string): void {
  if (!template.includes(ACTIVATION_PLACEHOLDER)) {
    throw new Error('commercial.md must contain {{ACTIVATION}}');
  }
}

export function getCommercialLicenseText(
  meta: SkillMetadata,
  license: LicenseValidationResult,
): string {
  requireActivationPlaceholder(COMMERCIAL_TEMPLATE);
  return COMMERCIAL_TEMPLATE.replace(ACTIVATION_PLACEHOLDER, activationFields(meta, license));
}

/**
 * Loads or generates a compliant LICENSE file for a skill
 */
export function resolveSkillLicense(
  meta: SkillMetadata,
  license: LicenseValidationResult,
  searchDir?: string,
): string {
  const base = searchDir ?? process.cwd();
  // Only the skill's own tier: a LICENSE under another tier's folder is not this skill's (B9),
  // and never the project's own LICENSE, which would misstate the skill's terms (B8).
  const candidatePaths = [
    path.join(base, 'skills', meta.tier, meta.id, 'LICENSE'),
    ...(meta.tier === 'free' ? [] : [path.join(base, 'skills', meta.tier, 'LICENSE')]),
    path.join(base, 'skills', meta.id, 'LICENSE'),
  ];

  for (const file of candidatePaths) {
    const terms = licenseFileText(file);
    if (terms !== null) {
      return meta.tier === 'free' ? terms : withActivation(terms, meta, license);
    }
  }

  return meta.tier === 'free' ? DEFAULT_MIT_LICENSE : getCommercialLicenseText(meta, license);
}

/** @public Test helpers for empty / incomplete template failure paths. */
export { assertNonEmptyTemplate, requireActivationPlaceholder };
