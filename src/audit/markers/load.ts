import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBytesBounded } from '../../security/path-guard.js';
import type { MarkersCatalog } from './catalog.types.js';
import { parseMarkersCatalog } from './parse.js';
import type { ProjectMarker } from './project-marker.js';

const BYTES_PER_KIB = 1024;
const MAX_CATALOG_KIB = 256;
const MAX_INTEGRITY_KIB = 64;
const MAX_CATALOG_BYTES = MAX_CATALOG_KIB * BYTES_PER_KIB;
const MAX_INTEGRITY_BYTES = MAX_INTEGRITY_KIB * BYTES_PER_KIB;
const DIGEST_PREVIEW_CHARS = 12;

const MARKERS_DIR = path.dirname(fileURLToPath(import.meta.url));
const AUDIT_DIR = path.dirname(MARKERS_DIR);
const SHA3_512_HEX = /^[a-f0-9]{128}$/u;
const STACK_ID = /^[a-z][a-z0-9-]*$/u;

interface IntegrityManifest {
  readonly algorithm: 'sha3-512';
  readonly files: Readonly<Record<string, string>>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function digestSha3512(bytes: Uint8Array): string {
  return crypto.createHash('sha3-512').update(bytes).digest('hex');
}

/**
 * Ensures `absolute` stays under `root`. Exported so the containment branch is unit-testable
 * (syntactic path checks normally prevent resolveUnderAudit from ever failing this).
 */
function assertUnderRoot(absolute: string, root: string, detail: string): void {
  const rootResolved = path.resolve(root);
  const prefix = `${rootResolved}${path.sep}`;
  if (absolute !== rootResolved && !absolute.startsWith(prefix)) {
    throw new Error(detail);
  }
}

/** Parse integrity.json bytes (exported so failure paths need no shared-file mutation). */
function parseIntegrityManifest(raw: string): IntegrityManifest {
  if (raw.length === 0) {
    throw new Error('markers/integrity.json is missing or exceeds the size limit');
  }
  const parsed: unknown = JSON.parse(raw);
  if (!isPlainObject(parsed) || parsed.algorithm !== 'sha3-512' || !isPlainObject(parsed.files)) {
    throw new Error('markers/integrity.json must declare algorithm sha3-512 and a files map');
  }
  const files: Record<string, string> = {};
  for (const [name, digest] of Object.entries(parsed.files)) {
    if (
      typeof name !== 'string' ||
      !name.endsWith('.json') ||
      name.includes('..') ||
      typeof digest !== 'string' ||
      !SHA3_512_HEX.test(digest)
    ) {
      throw new Error(`markers/integrity.json has an invalid entry for ${JSON.stringify(name)}`);
    }
    files[name] = digest;
  }
  if (Object.keys(files).length === 0) {
    throw new Error('markers/integrity.json lists no catalogs');
  }
  return { algorithm: 'sha3-512', files };
}

/** Read and parse an integrity manifest path (exported for missing/empty file tests). */
function readIntegrityManifest(absolute: string): IntegrityManifest {
  let bytes: Buffer;
  try {
    bytes = readBytesBounded(absolute, MAX_INTEGRITY_BYTES);
  } catch (error) {
    throw new Error('markers/integrity.json is missing or exceeds the size limit', {
      cause: error,
    });
  }
  return parseIntegrityManifest(bytes.toString('utf8'));
}

/** Read a catalog file under the size cap (exported for missing/empty file tests). */
function readCatalogBytes(absolute: string, relPath: string): Buffer {
  let bytes: Buffer;
  try {
    bytes = readBytesBounded(absolute, MAX_CATALOG_BYTES);
  } catch (error) {
    throw new Error(
      `Invalid markers catalog "${relPath}": file is missing or exceeds the size limit`,
      { cause: error },
    );
  }
  if (bytes.length === 0) {
    throw new Error(
      `Invalid markers catalog "${relPath}": file is missing or exceeds the size limit`,
    );
  }
  return bytes;
}

/** Verify catalog bytes against the integrity digest (exported for mismatch tests). */
function assertCatalogDigest(relPath: string, bytes: Buffer, expected: string): void {
  const actual = digestSha3512(bytes);
  if (actual !== expected) {
    throw new Error(
      `Invalid markers catalog "${relPath}": integrity mismatch (expected ${expected.slice(0, DIGEST_PREVIEW_CHARS)}…, got ${actual.slice(0, DIGEST_PREVIEW_CHARS)}…)`,
    );
  }
}

/** Resolves a catalog path so it cannot escape the audit tree. */
function resolveUnderAudit(relPath: string): string {
  const refuse = `Refusing markers path outside the audit catalog: ${JSON.stringify(relPath)}`;
  if (
    path.isAbsolute(relPath) ||
    relPath.includes('\\') ||
    relPath.split('/').includes('..') ||
    path.posix.normalize(relPath) !== relPath
  ) {
    throw new Error(refuse);
  }
  const absolute = path.resolve(AUDIT_DIR, relPath);
  assertUnderRoot(absolute, AUDIT_DIR, refuse);
  return absolute;
}

/**
 * Loads marker JSON catalogs under src/audit/, verifies SHA3-512 against integrity.json,
 * and caches successful loads. One shared instance is enough for the process.
 */
class MarkersLoader {
  readonly #catalogs = new Map<string, MarkersCatalog>();
  #integrity: IntegrityManifest | undefined;

  #loadIntegrity(): IntegrityManifest {
    if (this.#integrity) {
      return this.#integrity;
    }
    this.#integrity = readIntegrityManifest(path.join(MARKERS_DIR, 'integrity.json'));
    return this.#integrity;
  }

  /** Loads one catalog, verifying its digest; cached after the first success. */
  load(relPath: string): MarkersCatalog {
    const cached = this.#catalogs.get(relPath);
    if (cached) {
      return cached;
    }
    const absolute = resolveUnderAudit(relPath);
    const expected = this.#loadIntegrity().files[relPath];
    if (!expected) {
      throw new Error(`Markers catalog is not listed in markers/integrity.json: ${relPath}`);
    }
    const bytes = readCatalogBytes(absolute, relPath);
    assertCatalogDigest(relPath, bytes, expected);
    const catalog = parseMarkersCatalog(relPath, bytes.toString('utf8'));
    this.#catalogs.set(relPath, catalog);
    return catalog;
  }

  /** Loads `languages/<stack>/markers.json`. */
  loadStack(stack: string): MarkersCatalog {
    if (!STACK_ID.test(stack)) {
      throw new Error(`Invalid markers stack id: ${JSON.stringify(stack)}`);
    }
    return this.load(`languages/${stack}/markers.json`);
  }

  /** Marker map for one stack catalog. */
  loadStackMarkers(stack: string): Readonly<Record<string, ProjectMarker>> {
    return this.loadStack(stack).markers;
  }

  /** Drops cached catalogs and the integrity manifest (tests). */
  clearCache(): void {
    this.#catalogs.clear();
    this.#integrity = undefined;
  }
}

const defaultLoader = new MarkersLoader();

export function loadMarkersCatalog(relPath: string): MarkersCatalog {
  return defaultLoader.load(relPath);
}

export function loadStackCatalog(stack: string): MarkersCatalog {
  return defaultLoader.loadStack(stack);
}

export function loadStackMarkers(stack: string): Readonly<Record<string, ProjectMarker>> {
  return defaultLoader.loadStackMarkers(stack);
}

/** Test helper: clears the shared loader caches. */
export function clearMarkersCatalogCache(): void {
  defaultLoader.clearCache();
}

export type { MarkersCatalog } from './catalog.types.js';
/** @public Test helpers for integrity and path-boundary failure paths. */
export {
  assertCatalogDigest,
  assertUnderRoot,
  parseIntegrityManifest,
  readCatalogBytes,
  readIntegrityManifest,
};
