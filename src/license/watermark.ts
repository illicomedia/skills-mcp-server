/**
 * The provenance watermark: one HTML comment line above a paid skill's installed copy and above
 * every get_skill_rules answer. It names the license id (never a person: GDPR action G2), the skill
 * and a canary token.
 *
 * The token is a canary, not a signature: its HMAC key ships in this package, so anyone can forge or
 * strip a mark (attack-vector checklist L5) until an issuer-signed mark replaces it (roadmap R7).
 */

import crypto from 'node:crypto';
import type { LicenseValidationResult } from './license.types.js';

/** Key of the canary token's HMAC: public by design (see the module header). */
const CANARY_KEY = 'fredo-qa-skills-provenance-v1';

/** Hex characters of the HMAC kept in a mark. */
const TOKEN_LENGTH = 16;

/** "YYYY-MM-DD": the UTC day part of an ISO-8601 instant. */
const ISO_DATE_LENGTH = 10;

/** What a mark names when there is no license id (the free tier). */
const COMMUNITY = 'community';

/** A character a license id may not carry into the comment: each one becomes '_'. */
const UNSAFE_ID_CHAR = /[^A-Za-z0-9_/-]/gu;

/** A catalog skill id: the only kind a mark may name. */
const SKILL_ID = /^[a-z0-9-]+$/u;

/** The exact line a mark renders; a round-trip test keeps it in step with the constructor. */
const MARK_LINE =
  /^<!-- Fredo QA Skills Provenance: License=[A-Za-z0-9_/-]+; Skill=[a-z0-9-]+; Token=[0-9a-f]{16}; Copyright \(c\) Frédéric Charles Viallet -->$/u;

/** Between a mark and the text under it. */
const SEPARATOR = '\n\n';

/**
 * The provenance mark of one skill under one license on one UTC day: an immutable value, built by
 * `forLicense` and written above a text by `applyTo`. Only letters, digits, '-', '_' and '/' of the
 * license id reach the comment, so no id can close it or add a line.
 */
class ProvenanceWatermark {
  /** The comment line, rendered once. */
  readonly #line: string;

  private constructor(provenance: string, skillId: string, day: string) {
    if (!SKILL_ID.test(skillId)) {
      throw new Error(`Watermark refused: ${JSON.stringify(skillId)} is not a catalog skill id.`);
    }
    const id = provenance.replace(UNSAFE_ID_CHAR, '_');
    const token = crypto
      .createHmac('sha256', CANARY_KEY)
      .update(`${id}:${skillId}:${day}`)
      .digest('hex')
      .slice(0, TOKEN_LENGTH);
    this.#line = `<!-- Fredo QA Skills Provenance: License=${id}; Skill=${skillId}; Token=${token}; Copyright (c) Frédéric Charles Viallet -->`;
  }

  /**
   * The mark of `skillId` under `license`, dated by the UTC day of `now`. It names the license id,
   * or "community" without one.
   */
  static forLicense(
    license: LicenseValidationResult,
    skillId: string,
    now: Date = new Date(),
  ): ProvenanceWatermark {
    const day = now.toISOString().slice(0, ISO_DATE_LENGTH);
    return new ProvenanceWatermark(license.licenseId || COMMUNITY, skillId, day);
  }

  /** The comment line itself. */
  get line(): string {
    return this.#line;
  }

  /**
   * `text` under this mark. A mark the text already starts with is replaced, never stacked, so a
   * copy carries one mark: the current one (B10).
   */
  applyTo(text: string): string {
    return `${this.#line}${SEPARATOR}${ProvenanceWatermark.#withoutMark(text)}`;
  }

  /**
   * `text` without the mark on its first line: that exact line and its blank line, nothing else. A
   * line that only looks like a mark, or a mark further down, is the skill's own text.
   */
  static #withoutMark(text: string): string {
    const end = text.indexOf(SEPARATOR);
    return end !== -1 && MARK_LINE.test(text.slice(0, end))
      ? text.slice(end + SEPARATOR.length)
      : text;
  }
}

export { ProvenanceWatermark };
