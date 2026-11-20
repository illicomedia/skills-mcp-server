/**
 * One public key that may sign licenses, as OpenSSL (node:crypto) parsed and checked it. The key
 * is held as the parsed key object, never as text, so every signature check uses the very key that
 * passed the checks.
 */

import crypto from 'node:crypto';
import { fingerprintOf } from '../assets/fingerprint.js';

/** Exactly one PEM block labelled PUBLIC KEY: no other block, no header, lines of 64 at most. */
const PUBLIC_KEY_PEM =
  /^-----BEGIN PUBLIC KEY-----\n(?<body>(?:[A-Za-z0-9+/=]{1,64}\n)+)-----END PUBLIC KEY-----\n?$/u;

/** Stops the load: the key in `file` failed a check. */
function refuse(file: string, reason: string): never {
  throw new Error(`license trust: ${file} ${reason}`);
}

/** The DER bytes inside a PEM that holds exactly one PUBLIC KEY block of strict base64. */
function derOf(pem: string, file: string): Buffer {
  const groups = PUBLIC_KEY_PEM.exec(pem)?.groups;
  if (groups === undefined) {
    refuse(file, 'is not one PEM public key');
  }
  const base64 = groups.body.replaceAll('\n', '');
  const der = Buffer.from(base64, 'base64');
  if (der.toString('base64') !== base64) {
    refuse(file, 'is not strict base64');
  }
  return der;
}

/**
 * An Ed25519 public key trusted to sign licenses. Built only by `fromPem`, so holding one is proof
 * that the key passed every check.
 */
class TrustedKey {
  readonly #key: crypto.KeyObject;

  private constructor(key: crypto.KeyObject) {
    this.#key = key;
  }

  /**
   * The key that `pem`, read from `file`, holds. It must be one strict PEM PUBLIC KEY block that
   * OpenSSL parses as an SPKI public key, Ed25519, canonically encoded (OpenSSL accepts some
   * other encodings), whose DER has the SHA3-512 `fingerprint`. Throws, naming `file`, at the
   * first check that fails.
   */
  static fromPem(pem: string, file: string, fingerprint: string): TrustedKey {
    const der = derOf(pem, file);
    let key: crypto.KeyObject;
    try {
      key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
    } catch {
      refuse(file, 'is not an SPKI public key');
    }
    if (key.asymmetricKeyType !== 'ed25519') {
      refuse(file, 'is not an Ed25519 key');
    }
    if (!key.export({ type: 'spki', format: 'der' }).equals(der)) {
      refuse(file, 'is not canonically encoded');
    }
    if (fingerprintOf(der) !== fingerprint) {
      refuse(file, 'does not match its pinned fingerprint');
    }
    return new TrustedKey(key);
  }

  /**
   * Whether `signature` is this key's Ed25519 signature of exactly `payload`. Any other signature
   * (another key's, of other bytes, of another length) is false; it never throws.
   */
  verifies(payload: Uint8Array, signature: Uint8Array): boolean {
    return crypto.verify(null, payload, this.#key, signature);
  }
}

export { TrustedKey };
