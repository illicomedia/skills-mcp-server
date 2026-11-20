/**
 * Trust anchors of signed licenses: the Ed25519 public keys that may sign a license, and this
 * build's release date (version retention).
 *
 * keys/trust.json lists each key id with its PEM file and the SHA3-512 fingerprint of its DER SPKI.
 * When this module loads, every key becomes a TrustedKey (parsed and checked by OpenSSL, see
 * trusted-key.ts). A malformed, private, foreign or swapped key stops the server, instead of
 * quietly failing every license. Signing keys never ship: they stay in the license-issuing service.
 * With no key listed, no paid license verifies and the server runs in free mode.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundledText } from '../assets/bundle-file.js';
import { isFingerprint } from '../assets/fingerprint.js';
import { TrustedKey } from './trusted-key.js';

const KEYS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'keys');

const MANIFEST = 'trust.json';

/** A key id, as license files name it in `key_id`. */
const KEY_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;

/** A key file in the keys folder: no folder part, so no path can leave it. */
const PEM_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.pem$/u;

/** A release date as `pnpm release` writes it. */
const RELEASE_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

const MANIFEST_FIELDS: readonly string[] = ['keys', 'releaseDate'];
const ENTRY_FIELDS: readonly string[] = ['file', 'fingerprint'];

/** One key of trust.json: its file and pinned fingerprint. */
interface KeyEntry {
  readonly file: string;
  readonly fingerprint: string;
}

/** trust.json, checked. */
interface Manifest {
  readonly releaseDate: string;
  readonly keys: ReadonlyMap<string, KeyEntry>;
}

function refuse(reason: string): never {
  throw new Error(`license trust: ${MANIFEST} ${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Throws on a field `record` may not hold. */
function onlyFields(record: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(record).find((field) => !allowed.includes(field));
  if (unknown !== undefined) {
    refuse(`has an unknown field ${JSON.stringify(unknown)}`);
  }
}

/** A real UTC instant, written as the release tooling writes it (Feb 30 is refused). */
function isReleaseDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    RELEASE_DATE.test(value) &&
    new Date(value).toISOString() === value.replace('Z', '.000Z')
  );
}

function parseEntry(id: string, value: unknown): KeyEntry {
  if (!KEY_ID.test(id)) {
    refuse(`key id ${JSON.stringify(id)} is not a key id`);
  }
  if (!isRecord(value)) {
    refuse(`entry ${JSON.stringify(id)} must be an object`);
  }
  onlyFields(value, ENTRY_FIELDS);
  if (typeof value.file !== 'string' || !PEM_FILE.test(value.file)) {
    refuse(`file of ${JSON.stringify(id)} must be a .pem file of the keys folder`);
  }
  if (!isFingerprint(value.fingerprint)) {
    refuse(`fingerprint of ${JSON.stringify(id)} must be "sha3-512:<128 hex>"`);
  }
  return { file: value.file, fingerprint: value.fingerprint };
}

function parseManifest(text: string): Manifest {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    refuse('is not valid JSON');
  }
  if (!isRecord(data)) {
    refuse('must be a JSON object');
  }
  onlyFields(data, MANIFEST_FIELDS);
  if (!isReleaseDate(data.releaseDate)) {
    refuse('releaseDate must be a UTC instant such as 2026-11-12T00:00:00Z');
  }
  if (!isRecord(data.keys)) {
    refuse('keys must be an object');
  }
  const keys = new Map<string, KeyEntry>();
  for (const [id, value] of Object.entries(data.keys)) {
    keys.set(id, parseEntry(id, value));
  }
  return { releaseDate: data.releaseDate, keys };
}

function readKeyFile(dir: string, file: string): string {
  try {
    return readBundledText(dir, file);
  } catch (error) {
    throw new Error(`license trust: cannot read ${file}`, { cause: error });
  }
}

/**
 * The verified trust anchors of one keys folder. Built only by `load`, so holding one is proof that
 * trust.json and every key it lists passed the checks of this module and of TrustedKey.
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
   * Reads and verifies `dir`/trust.json and every key it lists. Throws at the first problem: no
   * anchor is used unless all of them pass.
   */
  static load(dir: string): TrustAnchors {
    const manifest = parseManifest(readKeyFile(dir, MANIFEST));
    const keys = new Map<string, TrustedKey>();
    for (const [id, entry] of manifest.keys) {
      keys.set(id, TrustedKey.fromPem(readKeyFile(dir, entry.file), entry.file, entry.fingerprint));
    }
    return new TrustAnchors(manifest.releaseDate, keys);
  }

  /**
   * The key a license names in `key_id`, or undefined when this build does not trust it. A lookup
   * in a Map: no name an object inherits (`constructor`, `__proto__`) is ever a key.
   */
  key(keyId: string): TrustedKey | undefined {
    return this.#keys.get(keyId);
  }
}

/** The anchors this package ships (keys/ next to this module), verified when the module loads. */
const TRUST_ANCHORS = TrustAnchors.load(KEYS_DIR);

export { TRUST_ANCHORS, TrustAnchors };
