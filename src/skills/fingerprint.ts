/**
 * SHA3-512 fingerprints, written "sha3-512:<128 hex>": the algorithm is named, so it can change
 * without a format change. The skills catalog pins each skill's files with them.
 */

import crypto from 'node:crypto';

/** The fingerprint of `data`: its bytes, or a string's UTF-8 bytes. */
function fingerprintOf(data: string | Uint8Array): string {
  return `sha3-512:${crypto.createHash('sha3-512').update(data).digest('hex')}`;
}

export { fingerprintOf };
