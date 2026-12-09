import type { LicenseValidationResult } from '../../license/license.types.js';
import { PRICING_URL } from '../../links.js';
import type { ToolArguments } from '../executor.types.js';
import { adviceOf } from './advice.js';
import { READ_ONLY } from './annotations.js';
import { BOOLEAN, NULLABLE_STRING, objectOf, oneOf, STRING, TIER } from './output-schema.js';
import type { ToolHandler } from './types.js';

/**
 * What verify_license reports: the license works, its seat is not active now (expired, or not
 * valid yet), its updates ended before this build, or the free tier.
 */
function licenseStatus(
  license: LicenseValidationResult,
): 'ACTIVE' | 'SEAT_INACTIVE' | 'UPDATES_ENDED' | 'FREE_TIER' {
  if (license.valid) {
    return 'ACTIVE';
  }
  if (license.seatInactive) {
    return 'SEAT_INACTIVE';
  }
  return license.isExpired ? 'UPDATES_ENDED' : 'FREE_TIER';
}

const definition = {
  name: 'verify_license',
  description:
    'Inspect the current Fredo QA license: signature validity, tier, licensee or organization, seat and its validity (seat files), last covered release date (updates_until), and fallback status.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      license_key: {
        type: 'string',
        description:
          'Optional signed license file (path or JSON content) to inspect without modifying session state',
      },
    },
    additionalProperties: false as const,
  },
};

const outputSchema = objectOf(
  {
    status: oneOf('ACTIVE', 'SEAT_INACTIVE', 'UPDATES_ENDED', 'FREE_TIER'),
    tier: TIER,
    customer: STRING,
    licenseId: NULLABLE_STRING,
    seatId: NULLABLE_STRING,
    validUntil: NULLABLE_STRING,
    updatesUntil: NULLABLE_STRING,
    fallbackMode: BOOLEAN,
    message: STRING,
    portal: STRING,
  },
  { updateAdvice: STRING },
);

function run({ license }: Parameters<ToolHandler['run']>[0]) {
  return {
    status: licenseStatus(license),
    tier: license.tier.toUpperCase(),
    customer: license.customerName || 'Community User',
    licenseId: license.licenseId ?? null,
    seatId: license.seatId ?? null,
    validUntil: license.validUntil ?? null,
    updatesUntil: license.updatesUntil ?? null,
    fallbackMode: license.fallbackMode,
    message: license.message,
    portal: PRICING_URL,
    ...adviceOf(license),
  };
}

/** The answer of a call that failed: no license verified, the free tier's fallback, and why. */
function failure(_args: ToolArguments, message: string) {
  return {
    status: 'FREE_TIER',
    tier: 'FREE',
    customer: '',
    licenseId: null,
    seatId: null,
    validUntil: null,
    updatesUntil: null,
    fallbackMode: true,
    message,
    portal: PRICING_URL,
  };
}

const verifyLicense: ToolHandler = {
  failure,
  definition,
  title: 'Check the license',
  annotations: READ_ONLY,
  inspectsLicense: true,
  outputSchema,
  run,
};

export { verifyLicense };
