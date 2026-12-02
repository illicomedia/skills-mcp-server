import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { errorMessage } from '../error-message.js';
import { PRICING_URL } from '../links.js';
import { exists, readTextBounded } from '../security/path-guard.js';
import { parseLicense, SEAT_SCHEMA_VERSION } from './format.js';
import type { LicenseDocument, LicenseV1, SeatLicense } from './format.types.js';
import { TRUST_ANCHORS, type TrustAnchors } from './keys.js';
import type { LicenseOptions, LicenseValidationResult } from './license.types.js';
import { seatProblem } from './seat.js';

/** 64 KiB: a license file is a few hundred bytes. */
const MAX_LICENSE_BYTES = 65_536;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

const USER_LICENSE_PATH = ['.config', 'fredo-qa', 'license.json'];

const PROJECT_LICENSE_FILE = '.qa-license.json';

/**
 * How to provide a license, true for every client: the license file first, since a modern
 * (stateless) client has no set_license_key, which only initialize-handshake clients have.
 */
const LICENSE_HOW_TO = `a signed license file at ~/.config/fredo-qa/license.json or ${PROJECT_LICENSE_FILE} in the project, or the license_key argument of a tool that takes one (clients that use the initialize handshake can also call 'set_license_key')`;

const NO_LICENSE_MESSAGE = `No license file found. Free tier active: all MIT skills are available. To unlock Pro or Enterprise skills, provide ${LICENSE_HOW_TO}.`;

const UNUSABLE_PATH_MESSAGE =
  'License file could not be used: the path is missing, unreadable, or not a valid signed license. Free tier active. To see the exact reason, place the file at ~/.config/fredo-qa/license.json or pass its JSON content instead of its path.';

/**
 * UTF-16 code-unit order, the order of a plain sort() of strings: canonical JSON (and so every
 * signature) depends on it. Never a locale order.
 */
function compareCodeUnits(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

/** Canonical JSON (RFC 8785 for the value types a license uses): sorted keys, no whitespace. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const members = Object.keys(record)
      .sort(compareCodeUnits)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${members.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** What a paid tier unlocks, in words. */
function scopeOf(tier: 'pro' | 'enterprise'): string {
  return tier === 'enterprise' ? 'Pro and Enterprise' : 'Pro';
}

function freeTier(
  message: string,
  extra: Partial<LicenseValidationResult> = {},
): LicenseValidationResult {
  return {
    valid: false,
    tier: 'free',
    keyType: 'none',
    isExpired: false,
    fallbackMode: true,
    message,
    ...extra,
  };
}

/** The license text (inline JSON, or a path to read), or the free tier when it cannot be read. */
function licenseText(source: string | undefined): string | LicenseValidationResult {
  const trimmed = source?.trim();
  try {
    if (trimmed?.startsWith('{')) {
      // The same cap as for a file, measured on what the caller sent (before trimming).
      if (Buffer.byteLength(source as string, 'utf8') > MAX_LICENSE_BYTES) {
        throw new Error(`file exceeds ${MAX_LICENSE_BYTES} bytes`);
      }
      return trimmed;
    }
    return readTextBounded(path.resolve(trimmed as string), MAX_LICENSE_BYTES);
  } catch (error) {
    return freeTier(`License file could not be read (${errorMessage(error)}). Free tier active.`);
  }
}

/**
 * Verifies Ed25519-signed licenses against one set of trust anchors (keys and release date) and
 * search roots. Stateless helpers (canonicalJson, parseLicense) stay as functions.
 */
class LicenseValidator {
  readonly #trust: TrustAnchors;
  readonly #homeDir: string;
  readonly #projectRoot: string;
  readonly #now: () => number;

  constructor(options: LicenseOptions = {}) {
    this.#trust = options.trust ?? TRUST_ANCHORS;
    this.#homeDir = options.homeDir ?? os.homedir();
    this.#projectRoot = options.projectRoot ?? process.cwd();
    this.#now = options.now ?? Date.now;
  }

  /**
   * Verifies a license and returns the tier it unlocks for this build.
   * `source` is the license JSON itself or a path to it; when omitted, the license file is
   * discovered from ~/.config/fredo-qa/license.json, then .qa-license.json at the project root
   * (see #discover).
   * Any failure degrades to the free tier.
   *
   * A path given by the caller can name any file, so its failures get one message unless the file
   * is a license whose signature verified: the answer never tells whether that file exists, is a
   * folder or a device, is JSON or looks like a license. Inline JSON (content the caller holds) and
   * the fixed locations keep the reason.
   */
  validate(source?: string): LicenseValidationResult {
    const trimmed = source?.trim() ?? '';
    if (trimmed === '') {
      return this.#discover();
    }
    const result = this.#validateDetailed(source);
    const callerPath = !trimmed.startsWith('{');
    return callerPath && result.keyType !== 'signed' ? freeTier(UNUSABLE_PATH_MESSAGE) : result;
  }

  #validateDetailed(source?: string): LicenseValidationResult {
    const text = licenseText(source);
    if (typeof text !== 'string') {
      return text;
    }
    const doc = parseLicense(text);
    if (typeof doc === 'string') {
      return freeTier(`Invalid license: ${doc}. Free tier active.`);
    }
    const signatureError = this.#verifySignature(doc);
    if (signatureError) {
      return freeTier(`Invalid license: ${signatureError}. Free tier active.`);
    }

    return doc.schema_version === SEAT_SCHEMA_VERSION ? this.#seatResult(doc) : this.#v1Result(doc);
  }

  /**
   * A verified format 1 license: it unlocks every build released up to its updates_until, for
   * ever (version retention). The clock plays no part.
   */
  #v1Result(doc: LicenseV1): LicenseValidationResult {
    const identity = {
      keyType: 'signed' as const,
      customerName: doc.licensee,
      licenseId: doc.license_id,
      updatesUntil: doc.updates_until,
    };
    return this.#within(doc, identity, {
      holder: `License ${doc.license_id}`,
      retention: 'Earlier builds stay unlocked. ',
      verified: `Signed ${doc.tier} license ${doc.license_id} verified for ${doc.licensee}`,
    });
  }

  /**
   * A verified seat file (format 2): it unlocks its tier only while the seat is current by this
   * computer's clock, and for builds released up to its updates_until. It names no person: the
   * organization and the seat are opaque ids.
   */
  #seatResult(doc: SeatLicense): LicenseValidationResult {
    const identity = {
      keyType: 'signed' as const,
      customerName: doc.org_id,
      licenseId: doc.license_id,
      seatId: doc.seat_id,
      validUntil: doc.valid_until,
      updatesUntil: doc.updates_until,
      serverLatest: doc.server_latest,
      serverMinimum: doc.server_minimum,
    };
    const problem = seatProblem(doc, this.#now());
    if (problem !== null) {
      return freeTier(problem.message, { ...identity, seatInactive: problem.inactive });
    }
    return this.#within(doc, identity, {
      holder: `Seat ${doc.seat_id} of license ${doc.license_id}`,
      retention: '',
      verified: `Signed ${doc.tier} seat ${doc.seat_id} of organization ${doc.org_id} verified, valid until ${doc.valid_until}`,
    });
  }

  /**
   * A verified license, under the one rule both formats share: it unlocks its tier for this build
   * when the build was released up to its updates_until. `words` are the format's own: who holds
   * it, what it keeps of earlier builds, and how it was verified.
   */
  #within(
    doc: LicenseDocument,
    identity: Partial<LicenseValidationResult>,
    words: { holder: string; retention: string; verified: string },
  ): LicenseValidationResult {
    const { releaseDate } = this.#trust;
    if (Date.parse(releaseDate) > Date.parse(doc.updates_until)) {
      return freeTier(
        `${words.holder} covers releases up to ${doc.updates_until}; this build was released on ${releaseDate}. Free tier active. ${words.retention}To renew updates, visit ${PRICING_URL}`,
        { ...identity, isExpired: true },
      );
    }
    return {
      ...identity,
      valid: true,
      tier: doc.tier,
      keyType: 'signed',
      isExpired: false,
      fallbackMode: false,
      message: `${words.verified}. ${scopeOf(doc.tier)} skills unlocked.`,
    };
  }

  /**
   * The license of the fixed locations, in order: the user's, then the project's. The first that
   * unlocks a tier is used, and the next one is not read; when none does, the first one found
   * says why (an expired seat in the home folder does not hide a current project file). Fixed
   * locations only: the server reads no environment variable (decision D17).
   */
  #discover(): LicenseValidationResult {
    let first: LicenseValidationResult | undefined;
    for (const file of [
      path.join(this.#homeDir, ...USER_LICENSE_PATH),
      path.join(this.#projectRoot, PROJECT_LICENSE_FILE),
    ]) {
      if (exists(file)) {
        const result = this.#validateDetailed(file);
        if (result.valid) {
          return result;
        }
        first ??= result;
      }
    }
    return first ?? freeTier(NO_LICENSE_MESSAGE);
  }

  /** Why `doc`'s signature is not valid under the trust anchors, or null when it is. */
  #verifySignature(doc: LicenseDocument): string | null {
    const key = this.#trust.key(doc.key_id);
    if (key === undefined) {
      return 'license key id is not trusted by this build';
    }
    if (!BASE64.test(doc.signature)) {
      return 'license signature is not valid base64';
    }
    const { signature, ...body } = doc;
    const payload = Buffer.from(canonicalJson(body), 'utf8');
    return key.verifies(payload, Buffer.from(signature, 'base64'))
      ? null
      : 'license signature does not match its content';
  }
}

/**
 * Verifies an Ed25519-signed license file and returns the tier it unlocks for this build.
 * Convenience wrapper around LicenseValidator.
 */
function validateLicense(source?: string, options: LicenseOptions = {}): LicenseValidationResult {
  return new LicenseValidator(options).validate(source);
}

export type { LicenseOptions, LicenseValidationResult } from './license.types.js';
export { canonicalJson, LICENSE_HOW_TO, PROJECT_LICENSE_FILE, validateLicense };
