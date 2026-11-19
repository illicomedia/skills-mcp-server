/**
 * Trust anchors for signed licenses: public keys and this build's release date.
 * Key material lives in keys/*.pem (never in source); trust.json maps key ids to those files.
 * While the map is empty, no paid license verifies and the server runs in free mode.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundledText } from './bundle-file.js';

const KEYS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'keys');

const PEM_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.pem$/u;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

interface TrustManifest {
  releaseDate: string;
  keys: Record<string, string>;
}

/** Parse and validate trust.json body (exported for unit tests of failure paths). */
function parseTrustManifest(raw: string): TrustManifest {
  const data = JSON.parse(raw) as unknown;
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('license trust.json must be a JSON object');
  }
  const record = data as Record<string, unknown>;
  if (typeof record.releaseDate !== 'string' || !ISO_INSTANT.test(record.releaseDate)) {
    throw new Error('license trust.json releaseDate must be an ISO-8601 UTC timestamp');
  }
  if (record.keys === null || typeof record.keys !== 'object' || Array.isArray(record.keys)) {
    throw new Error('license trust.json keys must be an object');
  }
  const keys: Record<string, string> = {};
  for (const [id, fileName] of Object.entries(record.keys as Record<string, unknown>)) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error('license trust.json key id must be a non-empty string');
    }
    if (typeof fileName !== 'string' || !PEM_NAME.test(fileName)) {
      throw new Error(`license trust.json entry "${id}" must name a .pem file in keys/`);
    }
    keys[id] = fileName;
  }
  return { releaseDate: record.releaseDate, keys };
}

/** Reject private or non-SPKI PEMs (exported for unit tests of failure paths). */
function assertPublicPem(pem: string, fileName: string): string {
  const trimmed = pem.trim();
  if (!trimmed.includes('BEGIN PUBLIC KEY') || trimmed.includes('PRIVATE')) {
    throw new Error(`license PEM is not a public key: ${fileName}`);
  }
  return `${trimmed}\n`;
}

function readTrustManifest(): TrustManifest {
  return parseTrustManifest(readBundledText(KEYS_DIR, 'trust.json'));
}

function loadPem(fileName: string): string {
  return assertPublicPem(readBundledText(KEYS_DIR, fileName), fileName);
}

function loadTrustedKeys(manifest: TrustManifest): Readonly<Record<string, string>> {
  const loaded: Record<string, string> = {};
  for (const [id, fileName] of Object.entries(manifest.keys)) {
    loaded[id] = loadPem(fileName);
  }
  return Object.freeze(loaded);
}

const trust = readTrustManifest();

/** Ed25519 public keys (SPKI PEM) accepted for license files, indexed by key id. */
export const TRUSTED_LICENSE_KEYS: Readonly<Record<string, string>> = loadTrustedKeys(trust);

/**
 * Release date of this build. A license unlocks this build only when its
 * `updates_until` is on or after this date (version retention).
 */
export const SERVER_RELEASE_DATE = trust.releaseDate;

/** @public Test helpers for trust.json / PEM failure paths. */
export { assertPublicPem, parseTrustManifest };
