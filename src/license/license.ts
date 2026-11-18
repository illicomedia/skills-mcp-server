import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { PRICING_URL } from '../links.js';
import { exists, readTextBounded } from '../security/path-guard.js';
import type { LicenseValidationResult } from '../types.js';
import { type LicenseDocument, parseLicense } from './format.js';
import { SERVER_RELEASE_DATE, TRUSTED_LICENSE_KEYS } from './keys.js';

/** 64 KiB: a license file is a few hundred bytes. */
const MAX_LICENSE_BYTES = 65_536;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

/**
 * UTF-16 code-unit order, the order of a plain sort() of strings: canonical JSON (and so every
 * signature) depends on it. Never a locale order.
 */
function compareCodeUnits(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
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

function readLicenseFile(file: string): string {
  return readTextBounded(file, MAX_LICENSE_BYTES);
}

function discoverLicenseFile(options: LicenseOptions): string | undefined {
  // Fixed locations only: the server reads no environment variable (decision D17).
  const candidates = [
    path.join(options.homeDir ?? os.homedir(), ...USER_LICENSE_PATH),
    path.join(options.projectRoot ?? process.cwd(), PROJECT_LICENSE_FILE),
  ];
  return candidates.find((file): file is string => Boolean(file) && exists(file as string));
}

function verifySignature(
  doc: LicenseDocument,
  trustedKeys: Readonly<Record<string, string>>,
): string | null {
  const pem = Object.hasOwn(trustedKeys, doc.key_id) ? trustedKeys[doc.key_id] : undefined;
  if (!pem) {
    return 'license key id is not trusted by this build';
  }
  if (!BASE64.test(doc.signature)) {
    return 'license signature is not valid base64';
  }
  const { signature, ...body } = doc;
  try {
    const publicKey = crypto.createPublicKey(pem);
    if (publicKey.asymmetricKeyType !== 'ed25519') {
      return 'trusted license key is not an Ed25519 key';
    }
    const payload = Buffer.from(canonicalJson(body), 'utf8');
    if (crypto.verify(null, payload, publicKey, Buffer.from(signature, 'base64'))) {
      return null;
    }
  } catch {
    return 'license signature could not be verified';
  }
  return 'license signature does not match its content';
}

const UNUSABLE_PATH_MESSAGE =
  'License file could not be used: the path is missing, unreadable, or not a valid signed license. Free tier active. To see the exact reason, place the file at ~/.config/fredo-qa/license.json or pass its JSON content instead of its path.';

/** The license text (inline JSON, a path, or the discovered file), or the free tier without one. */
function licenseText(
  source: string | undefined,
  options: LicenseOptions,
): string | LicenseValidationResult {
  const trimmed = source?.trim();
  try {
    if (trimmed?.startsWith('{')) {
      // The same cap as for a file, measured on what the caller sent (before trimming).
      if (Buffer.byteLength(source as string, 'utf8') > MAX_LICENSE_BYTES) {
        throw new Error(`file exceeds ${MAX_LICENSE_BYTES} bytes`);
      }
      return trimmed;
    }
    const file = trimmed ? path.resolve(trimmed) : discoverLicenseFile(options);
    if (!file) {
      return freeTier(
        `No license file found. Free tier active: all MIT skills are available. To unlock Pro or Enterprise skills, place a signed license file at ~/.config/fredo-qa/license.json or ${PROJECT_LICENSE_FILE} in the project, or load it with the 'set_license_key' tool.`,
      );
    }
    return readLicenseFile(file);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return freeTier(`License file could not be read (${reason}). Free tier active.`);
  }
}

function validateLicenseDetailed(
  source?: string,
  options: LicenseOptions = {},
): LicenseValidationResult {
  const text = licenseText(source, options);
  if (typeof text !== 'string') {
    return text;
  }
  const doc = parseLicense(text);
  if (typeof doc === 'string') {
    return freeTier(`Invalid license: ${doc}. Free tier active.`);
  }
  const signatureError = verifySignature(doc, options.trustedKeys ?? TRUSTED_LICENSE_KEYS);
  if (signatureError) {
    return freeTier(`Invalid license: ${signatureError}. Free tier active.`);
  }

  const identity = {
    keyType: 'signed' as const,
    customerName: doc.licensee,
    licenseId: doc.license_id,
    updatesUntil: doc.updates_until,
  };
  const releaseDate = options.releaseDate ?? SERVER_RELEASE_DATE;
  if (Date.parse(releaseDate) > Date.parse(doc.updates_until)) {
    return freeTier(
      `License ${doc.license_id} covers releases up to ${doc.updates_until}; this build was released on ${releaseDate}. Free tier active. Earlier builds stay unlocked. To renew updates, visit ${PRICING_URL}`,
      { ...identity, isExpired: true },
    );
  }
  const scope = doc.tier === 'enterprise' ? 'Pro and Enterprise' : 'Pro';
  return {
    valid: true,
    tier: doc.tier,
    isExpired: false,
    fallbackMode: false,
    message: `Signed ${doc.tier} license ${doc.license_id} verified for ${doc.licensee}. ${scope} skills unlocked.`,
    ...identity,
  };
}

export const USER_LICENSE_PATH = ['.config', 'fredo-qa', 'license.json'];

export const PROJECT_LICENSE_FILE = '.qa-license.json';

export interface LicenseOptions {
  trustedKeys?: Readonly<Record<string, string>>;
  releaseDate?: string;
  homeDir?: string;
  projectRoot?: string;
}

/** Canonical JSON (RFC 8785 for the value types a license uses): sorted keys, no whitespace. */
export function canonicalJson(value: unknown): string {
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

/**
 * Verifies an Ed25519-signed license file and returns the tier it unlocks for this build.
 * `source` is the license JSON itself or a path to it; when omitted, the license file is
 * discovered from ~/.config/fredo-qa/license.json, then
 * .qa-license.json at the project root. Any failure degrades to the free tier.
 *
 * A path given by the caller can name any file, so its failures all get one message: the answer
 * never tells whether that file exists, is a folder or a device, is JSON or looks like a
 * license. Inline JSON (content the caller holds) and the fixed locations keep the reason.
 */
export function validateLicense(
  source?: string,
  options: LicenseOptions = {},
): LicenseValidationResult {
  const result = validateLicenseDetailed(source, options);
  const trimmed = source?.trim() ?? '';
  const callerPath = trimmed !== '' && !trimmed.startsWith('{');
  return callerPath && !result.valid && !result.isExpired
    ? freeTier(UNUSABLE_PATH_MESSAGE)
    : result;
}

// 3.x compatibility: 3.2.1 exported these names from this module, and the package declares no
// "exports", so they stay importable here (tests/ci/dist-surface.test.ts). 4.0.0 removes them.
/** @public */
// biome-ignore lint/performance/noBarrelFile: 3.x compatibility re-exports of 3.2.1's import paths, not a barrel.
export { PRICING_URL } from '../links.js';
export { LICENSE_SCHEMA_URL, LICENSE_SCHEMA_VERSION } from './format.js';
/** @public */
export { generateCanaryWatermark, provenanceId } from './watermark.js';
