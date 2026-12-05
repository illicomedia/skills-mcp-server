import { validateLicense } from '../license/license.js';
import { confirmLicense } from '../license/status.js';
import type { ToolArguments, ToolSession } from './executor.types.js';
import type { ToolHandler, ToolOutput } from './tools/types.js';

/**
 * Runs a tool the server resolved, under the license of its call: a paid license is confirmed with
 * the website on every call (D42), never cached. Stateless object (not a class):
 * the session license lives on the server; `execute` stays assignable so tests can stub it.
 */
const ToolExecutor = {
  async execute(tool: ToolHandler, args: ToolArguments, session: ToolSession): Promise<ToolOutput> {
    const providedKey = typeof args.license_key === 'string' ? args.license_key.trim() : '';
    const license = await confirmLicense(
      validateLicense(providedKey || session.licenseKey, session.licenseOptions),
      session.licenseOptions?.status,
    );
    // A license passed with a call is used for that call. It becomes the session license only when
    // it verifies, where the era keeps one (legacy), and never through a tool that only inspects.
    const sessionUpdated =
      providedKey !== '' &&
      license.valid &&
      tool.inspectsLicense !== true &&
      session.keepLicense !== undefined;
    if (sessionUpdated) {
      session.keepLicense?.(providedKey);
    }
    return tool.run({ args, license, providedKey, sessionUpdated, catalog: session.catalog });
  },
};

export { ToolExecutor };
