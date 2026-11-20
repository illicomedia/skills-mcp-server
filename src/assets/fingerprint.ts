/**
 * SHA3-512 fingerprints, written "sha3-512:<128 hex>": the algorithm is named, so it can change
 * without a format change. The skills catalog pins itself and each skill's files with them;
 * trust.json pins each license key's DER with them.
 */

import crypto from 'node:crypto';

/** The one form of a fingerprint. */
const FINGERPRINT = /^sha3-512:[0-9a-f]{128}$/u;

/** The fingerprint of `data`: its bytes, or a string's UTF-8 bytes. */
function fingerprintOf(data: string | Uint8Array): string {
  return `sha3-512:${crypto.createHash('sha3-512').update(data).digest('hex')}`;
}

/** Whether `value` is a fingerprint in its one form. */
function isFingerprint(value: unknown): value is string {
  return typeof value === 'string' && FINGERPRINT.test(value);
}

export { fingerprintOf, isFingerprint };
