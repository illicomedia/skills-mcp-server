/**
 * Types for tool dispatch (ToolExecutor in executor.ts).
 */

import type { LicenseOptions } from '../license/license.js';
import type { SkillCatalog } from '../skills/skill-catalog.js';

/** Arguments object from a tools/call request. */
export type ToolArguments = Record<string, unknown>;

/** What a tool call runs against: the license to read, where a verified one is kept, the catalog. */
export interface ToolSession {
  licenseKey: string | undefined;
  /** Where a verified `license_key` becomes the session license: legacy requests only. */
  keepLicense?: (key: string) => void;
  licenseOptions?: LicenseOptions;
  /** The skill catalog the tools read and verify skills against. */
  catalog: SkillCatalog;
}
