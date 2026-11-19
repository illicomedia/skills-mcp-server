/**
 * The provenance watermark of an installed paid skill (and of get_skill_rules answers): an HTML
 * comment naming the license id, never a person (GDPR action G2).
 */

import crypto from 'node:crypto';
import type { LicenseValidationResult } from './license.types.js';

const HMAC_SALT = 'fredo-qa-skills-provenance-v1';

/** "YYYY-MM-DD", the day part of an ISO-8601 instant. */
const ISO_DATE_LENGTH = 10;

/** Hex characters of the HMAC kept in a watermark. */
const WATERMARK_TOKEN_LENGTH = 16;

/** The exact line `generateCanaryWatermark` writes. */
const WATERMARK_LINE =
  /^<!-- Fredo QA Skills Provenance: License=[A-Za-z0-9_/-]+; Skill=[a-z0-9-]+; Token=[0-9a-f]{16}; Copyright \(c\) Frédéric Charles Viallet -->$/u;

/**
 * The id written into provenance marks: the license id. Never a name or an email (GDPR action
 * G2): the marked files are committed and sent to AI providers.
 */
export function provenanceId(license: LicenseValidationResult): string {
  return license.licenseId || 'community';
}

/**
 * A skill's text without the watermark line install_skill wrote above it (that exact line and its
 * blank line, nothing else), so a served copy carries one watermark: the current one (B10).
 */
export function withoutWatermark(text: string): string {
  const end = text.indexOf('\n\n');
  const first = end === -1 ? '' : text.slice(0, end);
  return WATERMARK_LINE.test(first) ? text.slice(end + 2) : text;
}

/**
 * A comment-based canary watermark for provenance tracking of distributed skills. Only letters,
 * digits, '-', '_' and '/' are written, so no value can close the HTML comment or add a line.
 */
export function generateCanaryWatermark(provenance: string, skillId: string): string {
  const id = provenance.replace(/[^A-Za-z0-9_/-]/gu, '_');
  const hash = crypto
    .createHmac('sha256', HMAC_SALT)
    .update(`${id}:${skillId}:${new Date().toISOString().slice(0, ISO_DATE_LENGTH)}`)
    .digest('hex')
    .slice(0, WATERMARK_TOKEN_LENGTH);

  return `<!-- Fredo QA Skills Provenance: License=${id}; Skill=${skillId}; Token=${hash}; Copyright (c) Frédéric Charles Viallet -->`;
}
