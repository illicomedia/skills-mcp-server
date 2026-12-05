/**
 * The license status check (D42, D43): before a paid tier serves a call, the website says whether
 * the license is still good. The only network code of the server: one pinned URL, POST only, no
 * redirect, a short timeout, a small answer cap, nothing cached. Any failure is the free tier for
 * that call (fail closed). The answer is Ed25519-signed by a status key and echoes a fresh nonce,
 * so neither a forged nor a replayed answer unlocks anything.
 */

import crypto from 'node:crypto';
import { errorMessage } from '../error-message.js';
import { PRICING_URL } from '../links.js';
import { SERVER_VERSION } from '../version.js';
import { STATUS_KEYS } from './keys.js';
import { canonicalJson } from './license.js';
import type { LicenseValidationResult } from './license.types.js';
import type { TrustedKey } from './trusted-key.js';

/** The one URL the server ever requests. */
const STATUS_URL = 'https://www.illicomedia.com/api/v1/license/status';

const TIMEOUT_MS = 3000;

/** 32 random bytes: 43 base64url characters, the nonce the website accepts. */
const NONCE_BYTES = 32;

const HTTP_OK = 200;
const HTTP_TOO_MANY = 429;

/** The website's answers stay under 1 KiB; anything over 4 KiB is not one. */
const MAX_ANSWER_BYTES = 4096;

/** Statuses that keep the tier: `expired` too, since a file keeps its updates_until promise. */
const GOOD = new Set(['active', 'expired']);

/** Statuses that refuse it, with what they mean to the user. */
const REFUSED: Readonly<Record<string, string>> = {
  suspended: 'is suspended',
  revoked: 'was replaced by a new key (the new license file was emailed to its owner)',
  unknown: 'is not known to the license service',
};

const ANSWER_FIELDS = new Set([
  'checked_at',
  'key_id',
  'license_id',
  'nonce',
  'seat_id',
  'signature',
  'status',
]);

/** How the check reaches the website: the global fetch, and the keys this build trusts. Tests inject both. */
interface StatusCheckOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  keys?: ReadonlyMap<string, TrustedKey>;
}

/** The answer's body, at most `MAX_ANSWER_BYTES`; throws past the cap. */
async function boundedText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      throw new Error(`answer exceeds ${MAX_ANSWER_BYTES} bytes`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The answer's fields when it is a flat object of strings with only the known fields. */
function answerFields(text: string): Record<string, string> {
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('answer is not a JSON object');
  }
  const entries = Object.entries(parsed);
  if (!entries.every(([key, value]) => ANSWER_FIELDS.has(key) && typeof value === 'string')) {
    throw new Error('answer has unexpected fields');
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

/** The status the signed answer gives for exactly this request; throws when it is not one. */
function verifiedStatus(
  fields: Record<string, string>,
  request: Record<string, string>,
  keys: ReadonlyMap<string, TrustedKey>,
): string {
  const { signature, ...body } = fields;
  const key = keys.get(body.key_id ?? '');
  if (key === undefined || signature === undefined) {
    throw new Error('answer is not signed by a status key this build trusts');
  }
  if (!key.verifies(Buffer.from(canonicalJson(body), 'utf8'), Buffer.from(signature, 'base64'))) {
    throw new Error('answer signature does not match');
  }
  if (
    body.nonce !== request.nonce ||
    body.license_id !== request.license_id ||
    body.seat_id !== request.seat_id
  ) {
    throw new Error('answer is not for this request');
  }
  if (body.status === undefined || !(GOOD.has(body.status) || body.status in REFUSED)) {
    throw new Error('answer has an unknown status');
  }
  return body.status;
}

/** The free tier for this call, keeping who the license is. */
function refused(license: LicenseValidationResult, message: string): LicenseValidationResult {
  return { ...license, valid: false, tier: 'free', fallbackMode: true, message };
}

/** Asks the website about the license; resolves to the verified status, throws otherwise. */
async function askStatus(
  license: LicenseValidationResult,
  options: StatusCheckOptions,
): Promise<string> {
  const request: Record<string, string> = {
    license_id: license.licenseId ?? '',
    nonce: crypto.randomBytes(NONCE_BYTES).toString('base64url'),
    server_version: SERVER_VERSION,
  };
  if (license.seatId !== undefined) {
    request.seat_id = license.seatId;
  }
  const send = options.fetch ?? globalThis.fetch;
  const response = await send(STATUS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(request),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== HTTP_OK) {
    await response.body?.cancel();
    throw new Error(
      response.status === HTTP_TOO_MANY
        ? 'too many checks, try again in a minute'
        : `HTTP ${response.status}`,
    );
  }
  return verifiedStatus(
    answerFields(await boundedText(response)),
    request,
    options.keys ?? STATUS_KEYS,
  );
}

/**
 * `license` as the website confirms it: unchanged when it is not a paid one or when the website
 * says it is still good; otherwise the free tier for this call, saying why.
 */
async function confirmLicense(
  license: LicenseValidationResult,
  options: StatusCheckOptions = {},
): Promise<LicenseValidationResult> {
  if (!license.valid || license.tier === 'free') {
    return license;
  }
  const name = `License ${license.licenseId}`;
  let status: string;
  try {
    status = await askStatus(license, options);
  } catch (error) {
    return refused(
      license,
      `${name} could not be confirmed by the license service (${errorMessage(error)}). Free tier active for this call; paid skills come back once the service answers.`,
    );
  }
  const refusal = REFUSED[status];
  return refusal === undefined
    ? license
    : refused(license, `${name} ${refusal}. Free tier active. Manage your license: ${PRICING_URL}`);
}

export type { StatusCheckOptions };
export { confirmLicense, STATUS_URL };
