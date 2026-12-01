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

/** What a license id may hold in a mark: letters, digits, '-', '_' and '/'. */
const LICENSE_ID = /^[A-Za-z0-9_/-]+$/u;

/** A catalog skill id: the only kind a mark may name. */
const SKILL_ID = /^[a-z0-9-]+$/u;

const HEX_DIGITS = /^[0-9a-f]+$/u;

// The line of a mark, declared once and read by both `render` and `isMark`: what opens and closes
// it, and its fields in writing order, each with the values it accepts.
const OPEN = '<!-- Fredo QA Skills Provenance: ';
const CLOSE = '; Copyright (c) Frédéric Charles Viallet -->';
const FIELD_SEPARATOR = '; ';
const NAME_VALUE_SEPARATOR = '=';
const FIELDS = [
  { name: 'License', accepts: (value: string): boolean => LICENSE_ID.test(value) },
  { name: 'Skill', accepts: (value: string): boolean => SKILL_ID.test(value) },
  {
    name: 'Token',
    accepts: (value: string): boolean => value.length === TOKEN_LENGTH && HEX_DIGITS.test(value),
  },
] as const;

/** The value of each field of a mark. */
type MarkFields = Readonly<Record<(typeof FIELDS)[number]['name'], string>>;

/** Between a mark and the text under it. */
const SEPARATOR = '\n\n';

/** The line of a mark holding `values`, its fields in their declared order. */
function render(values: MarkFields): string {
  const fields = FIELDS.map(({ name }) => `${name}${NAME_VALUE_SEPARATOR}${values[name]}`);
  return `${OPEN}${fields.join(FIELD_SEPARATOR)}${CLOSE}`;
}

/** Whether `line` is a mark: the declared opening, every field in order with an accepted value, the closing. */
function isMark(line: string): boolean {
  if (!(line.startsWith(OPEN) && line.endsWith(CLOSE))) {
    return false;
  }
  const fields = line.slice(OPEN.length, line.length - CLOSE.length).split(FIELD_SEPARATOR);
  return (
    fields.length === FIELDS.length &&
    FIELDS.every(({ name, accepts }, index) => {
      const [field, value, ...extra] = fields[index].split(NAME_VALUE_SEPARATOR);
      return field === name && value !== undefined && extra.length === 0 && accepts(value);
    })
  );
}

/**
 * The provenance mark of one skill under one license on one UTC day: an immutable value, built by
 * `forLicense` and written above a text by `applyTo`. Only the characters `LICENSE_ID` accepts
 * reach the comment (any other becomes '_'), so no id can close it or add a line.
 */
class ProvenanceWatermark {
  /** The comment line, rendered once. */
  readonly #line: string;

  private constructor(provenance: string, skillId: string, day: string) {
    if (!SKILL_ID.test(skillId)) {
      throw new Error(`Watermark refused: ${JSON.stringify(skillId)} is not a catalog skill id.`);
    }
    const license = Array.from(provenance, (char) => (LICENSE_ID.test(char) ? char : '_')).join('');
    const token = crypto
      .createHmac('sha256', CANARY_KEY)
      .update(`${license}:${skillId}:${day}`)
      .digest('hex')
      .slice(0, TOKEN_LENGTH);
    this.#line = render({ License: license, Skill: skillId, Token: token });
  }

  /**
   * The mark of `skillId` under `license`, dated by the UTC day of `now`. It names the license id
   * and, for a seat file, its seat ("<license>/<seat>": the format 3.x marks already accept, so
   * their lines are still removed), or "community" without a license.
   */
  static forLicense(
    license: LicenseValidationResult,
    skillId: string,
    now: Date = new Date(),
  ): ProvenanceWatermark {
    const day = now.toISOString().slice(0, ISO_DATE_LENGTH);
    const id = [license.licenseId, license.seatId].filter(Boolean).join('/');
    return new ProvenanceWatermark(id || COMMUNITY, skillId, day);
  }

  /**
   * `text` under this mark. A mark the text already starts with is replaced, never stacked, so a
   * copy carries one mark: the current one (B10).
   */
  applyTo(text: string): string {
    return `${this.#line}${SEPARATOR}${ProvenanceWatermark.removeFrom(text)}`;
  }

  /**
   * `text` without the mark on its first line: that exact line and its blank line, nothing else. A
   * line that only looks like a mark, or a mark further down, is the skill's own text. This gives
   * back the published SKILL.md of an installed paid copy (its fingerprint is checked on that).
   */
  static removeFrom(text: string): string {
    const end = text.indexOf(SEPARATOR);
    return end !== -1 && isMark(text.slice(0, end)) ? text.slice(end + SEPARATOR.length) : text;
  }
}

export { ProvenanceWatermark };
