/**
 * Trust anchors of signed licenses: the Ed25519 public keys that may sign a license, and this
 * build's release date (version retention).
 *
 * keys/trust.json lists each key id with its PEM file and the SHA3-512 fingerprint of its DER SPKI.
 * When this module loads, OpenSSL (node:crypto) parses every key as an SPKI public key, and the key
 * must be Ed25519, canonically encoded, and match its fingerprint. A malformed, private, foreign or
 * swapped key stops the server, instead of quietly failing every license. Signing keys never ship:
 * they stay in the license-issuing service. With no key listed, no paid license verifies and the
 * server runs in free mode.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundledText } from '../assets/bundle-file.js';

const KEYS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'keys');

const MANIFEST = 'trust.json';

/** A key id, as license files name it in `key_id`. */
const KEY_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;

/** A key file in the keys folder: no folder part, so no path can leave it. */
const PEM_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.pem$/u;

/** A release date as `pnpm release` writes it. */
const RELEASE_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

/** "<algorithm>:<hex>": the algorithm is named, so it can change without a format change. */
const FINGERPRINT = /^sha3-512:[0-9a-f]{128}$/u;

/** Exactly one PEM block labelled PUBLIC KEY: no other block, no header, lines of 64 at most. */
const PUBLIC_KEY_PEM =
  /^-----BEGIN PUBLIC KEY-----\n(?<body>(?:[A-Za-z0-9+/=]{1,64}\n)+)-----END PUBLIC KEY-----\n?$/u;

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
  readonly keys: Readonly<Record<string, KeyEntry>>;
}

function refuse(reason: string): never {
  throw new Error(`license trust: ${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Throws on a field `record` may not hold. */
function onlyFields(record: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(record).find((field) => !allowed.includes(field));
  if (unknown !== undefined) {
    refuse(`${MANIFEST} has an unknown field ${JSON.stringify(unknown)}`);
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
    refuse(`${MANIFEST} key id ${JSON.stringify(id)} is not a key id`);
  }
  if (!isRecord(value)) {
    refuse(`${MANIFEST} entry ${JSON.stringify(id)} must be an object`);
  }
  onlyFields(value, ENTRY_FIELDS);
  if (typeof value.file !== 'string' || !PEM_FILE.test(value.file)) {
    refuse(`${MANIFEST} file of ${JSON.stringify(id)} must be a .pem file of the keys folder`);
  }
  if (typeof value.fingerprint !== 'string' || !FINGERPRINT.test(value.fingerprint)) {
    refuse(`${MANIFEST} fingerprint of ${JSON.stringify(id)} must be "sha3-512:<128 hex>"`);
  }
  return { file: value.file, fingerprint: value.fingerprint };
}

function parseManifest(text: string): Manifest {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    refuse(`${MANIFEST} is not valid JSON`);
  }
  if (!isRecord(data)) {
    refuse(`${MANIFEST} must be a JSON object`);
  }
  onlyFields(data, MANIFEST_FIELDS);
  if (!isReleaseDate(data.releaseDate)) {
    refuse(`${MANIFEST} releaseDate must be a UTC instant such as 2026-11-12T00:00:00Z`);
  }
  if (!isRecord(data.keys)) {
    refuse(`${MANIFEST} keys must be an object`);
  }
  const keys: Record<string, KeyEntry> = {};
  for (const [id, value] of Object.entries(data.keys)) {
    keys[id] = parseEntry(id, value);
  }
  return { releaseDate: data.releaseDate, keys };
}

/** The DER bytes inside a PEM that holds exactly one PUBLIC KEY block of strict base64. */
function derOf(pem: string, file: string): Buffer {
  const groups = PUBLIC_KEY_PEM.exec(pem)?.groups;
  if (groups === undefined) {
    refuse(`${file} is not one PEM public key`);
  }
  const base64 = groups.body.replaceAll('\n', '');
  const der = Buffer.from(base64, 'base64');
  if (der.toString('base64') !== base64) {
    refuse(`${file} is not strict base64`);
  }
  return der;
}

/** The canonical SPKI PEM of the Ed25519 public key `pem` holds, once OpenSSL has verified it. */
function verifiedKey(pem: string, entry: KeyEntry): string {
  const der = derOf(pem, entry.file);
  let key: crypto.KeyObject;
  try {
    key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch {
    refuse(`${entry.file} is not an SPKI public key`);
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    refuse(`${entry.file} is not an Ed25519 key`);
  }
  if (!key.export({ type: 'spki', format: 'der' }).equals(der)) {
    refuse(`${entry.file} is not canonically encoded`);
  }
  const fingerprint = `sha3-512:${crypto.createHash('sha3-512').update(der).digest('hex')}`;
  if (fingerprint !== entry.fingerprint) {
    refuse(`${entry.file} does not match its pinned fingerprint`);
  }
  return key.export({ type: 'spki', format: 'pem' }).toString();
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
 * trust.json and every key it lists passed the checks of this module.
 */
class TrustAnchors {
  /** This build's release date: a license unlocks it when its updates_until is not earlier. */
  readonly releaseDate: string;

  /** The trusted public keys by key id, as canonical SPKI PEM. */
  readonly keys: Readonly<Record<string, string>>;

  private constructor(releaseDate: string, keys: Readonly<Record<string, string>>) {
    this.releaseDate = releaseDate;
    this.keys = keys;
  }

  /** Reads and verifies `dir`/trust.json and every key it lists; throws at the first problem. */
  static load(dir: string): TrustAnchors {
    const manifest = parseManifest(readKeyFile(dir, MANIFEST));
    const keys: Record<string, string> = {};
    for (const [id, entry] of Object.entries(manifest.keys)) {
      keys[id] = verifiedKey(readKeyFile(dir, entry.file), entry);
    }
    return new TrustAnchors(manifest.releaseDate, Object.freeze(keys));
  }
}

const anchors = TrustAnchors.load(KEYS_DIR);

/** Ed25519 public keys (SPKI PEM) accepted for license files, indexed by key id. */
export const TRUSTED_LICENSE_KEYS: Readonly<Record<string, string>> = anchors.keys;

/**
 * Release date of this build. A license unlocks this build only when its
 * `updates_until` is on or after this date (version retention).
 */
export const SERVER_RELEASE_DATE = anchors.releaseDate;

export { TrustAnchors };
