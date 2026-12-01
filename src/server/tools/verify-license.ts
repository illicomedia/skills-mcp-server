import type { LicenseValidationResult } from '../../license/license.types.js';
import { PRICING_URL } from '../../links.js';
import { READ_ONLY } from './annotations.js';
import type { ToolHandler } from './types.js';

/** What verify_license reports: the license works, its updates ended, or the free tier. */
function licenseStatus(license: LicenseValidationResult): 'ACTIVE' | 'UPDATES_ENDED' | 'FREE_TIER' {
  if (license.valid) {
    return 'ACTIVE';
  }
  return license.isExpired ? 'UPDATES_ENDED' : 'FREE_TIER';
}

const definition = {
  name: 'verify_license',
  description:
    'Inspect the current Fredo QA license: signature validity, tier, licensee, last covered release date (updates_until), and fallback status.',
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

function run({ license }: Parameters<ToolHandler['run']>[0]): string {
  return JSON.stringify(
    {
      status: licenseStatus(license),
      tier: license.tier.toUpperCase(),
      customer: license.customerName || 'Community User',
      licenseId: license.licenseId ?? null,
      updatesUntil: license.updatesUntil ?? null,
      fallbackMode: license.fallbackMode,
      message: license.message,
      portal: PRICING_URL,
    },
    null,
    2,
  );
}

const verifyLicense: ToolHandler = {
  definition,
  title: 'Check the license',
  annotations: READ_ONLY,
  run,
};

export { verifyLicense };
