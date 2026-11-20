import { validateLicense } from '../license/license.js';
import type { ToolArguments, ToolSession } from './executor.types.js';
import { findToolHandler } from './tools/index.js';

/**
 * Dispatches a tools/call to the matching handler. Stateless object (not a class): session
 * license lives on the server; `execute` stays assignable so tests can stub it.
 */
const ToolExecutor = {
  execute(name: string, args: ToolArguments, session: ToolSession): string {
    const providedKey = typeof args.license_key === 'string' ? args.license_key.trim() : '';
    const license = validateLicense(providedKey || session.licenseKey, session.licenseOptions);
    // A license passed with a call is used for that call. It becomes the session license only when
    // it verifies, and never through verify_license, which only inspects.
    const sessionUpdated = providedKey !== '' && license.valid && name !== 'verify_license';
    if (sessionUpdated) {
      session.setLicenseKey(providedKey);
    }

    const handler = findToolHandler(name);
    if (!handler) {
      throw new Error(`Unsupported tool: ${name}`);
    }
    return handler.run({ args, license, providedKey, sessionUpdated, catalog: session.catalog });
  },
};

/** @public */
export type { ToolSession } from './executor.types.js';
export { ToolExecutor };
