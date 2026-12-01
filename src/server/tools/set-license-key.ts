import type { ToolHandler } from './types.js';

const definition = {
  name: 'set_license_key',
  description:
    'Set the signed Fredo QA Skills license file for the active session to unlock Pro or Enterprise skills.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      license_key: {
        type: 'string',
        description: 'Path to a signed license file (license.json) or its JSON content',
      },
    },
    required: ['license_key'],
    additionalProperties: false as const,
  },
};

function run({ providedKey, license, sessionUpdated }: Parameters<ToolHandler['run']>[0]): string {
  if (providedKey === '') {
    throw new Error('license_key is empty: pass a signed license file path or its JSON content.');
  }
  return JSON.stringify(
    {
      status: license.valid ? 'AUTHENTICATED' : 'FREE_TIER_FALLBACK',
      tier: license.tier.toUpperCase(),
      customer: license.customerName || 'Community User',
      licenseId: license.licenseId ?? null,
      updatesUntil: license.updatesUntil ?? null,
      valid: license.valid,
      sessionUpdated,
      message: sessionUpdated
        ? license.message
        : `${license.message} The session license is unchanged.`,
    },
    null,
    2,
  );
}

const setLicenseKey: ToolHandler = {
  definition,
  title: 'Set the session license',
  // Legacy-only, so no modern client is told; true anyway: it replaces the session license, and
  // setting the same license twice changes nothing more.
  annotations: Object.freeze({
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  }),
  run,
};

export { setLicenseKey };
