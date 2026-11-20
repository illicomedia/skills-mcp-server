/**
 * Data files the package ships but another repository produces (the skills catalog). Each one is
 * read through path-guard's bounded read, checked against the SHA3-512 fingerprint pinned in its
 * `<file>.sha3-512` sidecar, parsed, validated against its JSON Schema, and frozen. Any problem
 * throws: the data is used whole or not at all.
 */

import crypto from 'node:crypto';
import { readBytesBounded } from '../security/path-guard.js';
import { bundledPath } from './bundle-file.js';
import type { JsonSchema } from './json-schema.js';

/** The sidecar's one line: the algorithm, then the hex digest of the file's exact bytes. */
const PINNED_DIGEST = /^sha3-512:(?<hex>[0-9a-f]{128})\n?$/u;

const SIDECAR_SUFFIX = '.sha3-512';

const MAX_SIDECAR_BYTES = 256;

function refuse(file: string, reason: string): never {
  throw new Error(`bundled data: ${file} ${reason}`);
}

function readBytes(dir: string, file: string, maxBytes: number): Buffer {
  try {
    return readBytesBounded(bundledPath(dir, file), maxBytes);
  } catch (error) {
    throw new Error(`bundled data: cannot read ${file}`, { cause: error });
  }
}

/** Freezes `value` and everything inside it. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const inner of Object.values(value)) {
      deepFreeze(inner);
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * The JSON of `dir`/`file`, verified: its bytes match the pinned fingerprint, it parses, and it
 * follows `schema`. The caller's type `T` is the shape `schema` describes. Throws otherwise.
 */
function readVerifiedJson<T>(dir: string, file: string, schema: JsonSchema, maxBytes: number): T {
  const bytes = readBytes(dir, file, maxBytes);
  const sidecar = readBytes(dir, `${file}${SIDECAR_SUFFIX}`, MAX_SIDECAR_BYTES).toString('utf8');
  const pinned = PINNED_DIGEST.exec(sidecar)?.groups;
  if (pinned === undefined) {
    refuse(file, `has no valid ${SIDECAR_SUFFIX} pin (one line: "sha3-512:<128 hex>")`);
  }
  if (crypto.createHash('sha3-512').update(bytes).digest('hex') !== pinned.hex) {
    refuse(file, 'does not match its pinned SHA3-512 fingerprint');
  }
  let data: unknown;
  try {
    data = JSON.parse(bytes.toString('utf8'));
  } catch {
    refuse(file, 'is not valid JSON');
  }
  const problem = schema.problem(data);
  if (problem !== null) {
    refuse(file, `does not follow its schema: ${problem}`);
  }
  return deepFreeze(data as T);
}

export { readVerifiedJson };
