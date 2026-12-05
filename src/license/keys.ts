/**
 * Trust anchors of signed licenses: the keys of trust.ts, each checked by OpenSSL as a TrustedKey
 * when this module loads, and the build's release date (version retention). A malformed, private
 * or foreign key stops the server, instead of quietly failing every license. With no key listed,
 * no paid license verifies and the server runs in free mode.
 */

import { isRealInstant } from '../dates.js';
import { PUBLIC_KEYS, RELEASE_DATE, STATUS_PUBLIC_KEYS } from './trust.js';
import { TrustedKey } from './trusted-key.js';

/** A release date as `pnpm release` writes it: whole seconds, no fraction. */
const RELEASE_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

/** A real UTC instant, written as the release tooling writes it (Feb 30 is refused). */
function isReleaseDate(value: string): boolean {
  return RELEASE_INSTANT.test(value) && isRealInstant(value);
}

/**
 * The verified trust anchors of a build. Built only by `of`, so holding one is proof that the
 * release date and every key passed their checks.
 */
class TrustAnchors {
  /** This build's release date: a license unlocks it when its updates_until is not earlier. */
  readonly releaseDate: string;

  readonly #keys: ReadonlyMap<string, TrustedKey>;

  private constructor(releaseDate: string, keys: ReadonlyMap<string, TrustedKey>) {
    this.releaseDate = releaseDate;
    this.#keys = keys;
  }

  /**
   * The anchors of `publicKeys` (a PEM by key id) for a build released on `releaseDate`. Throws at
   * the first problem. The date is checked because an unreadable one would compare as no date at
   * all, and then no license could ever be found expired.
   */
  static of(releaseDate: string, publicKeys: Readonly<Record<string, string>>): TrustAnchors {
    if (!isReleaseDate(releaseDate)) {
      throw new Error(
        `license trust: release date ${JSON.stringify(releaseDate)} is not a UTC instant such as 2026-11-12T00:00:00Z`,
      );
    }
    return new TrustAnchors(releaseDate, trustedKeys(publicKeys));
  }

  /**
   * The key a license names in `key_id`, or undefined when this build does not trust it. A lookup
   * in a Map: no name an object inherits (`constructor`, `__proto__`) is ever a key.
   */
  key(keyId: string): TrustedKey | undefined {
    return this.#keys.get(keyId);
  }
}

/** The keys of `publicKeys` (a PEM by key id), each checked as a TrustedKey. Throws at the first bad one. */
function trustedKeys(
  publicKeys: Readonly<Record<string, string>>,
): ReadonlyMap<string, TrustedKey> {
  return new Map(Object.entries(publicKeys).map(([id, pem]) => [id, TrustedKey.fromPem(pem, id)]));
}

/** The anchors this build ships, verified when the module loads. */
const TRUST_ANCHORS = TrustAnchors.of(RELEASE_DATE, PUBLIC_KEYS);

/** The keys that may sign a license status answer, verified when the module loads. */
const STATUS_KEYS = trustedKeys(STATUS_PUBLIC_KEYS);

export { STATUS_KEYS, TRUST_ANCHORS, TrustAnchors, trustedKeys };
