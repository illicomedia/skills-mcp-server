/**
 * Types for tool dispatch (ToolExecutor in executor.ts).
 */

import type { LicenseOptions } from '../license/license.js';
import type { SkillCatalog } from '../skills/skill-catalog.js';

/** Arguments object from a tools/call request. */
export type ToolArguments = Record<string, unknown>;

/** What a tool call runs against: the session's license, how to replace it, its options. */
export interface ToolSession {
  licenseKey: string | undefined;
  setLicenseKey: (key: string) => void;
  licenseOptions?: LicenseOptions;
  /** The skill catalog the tools read and verify skills against. */
  catalog: SkillCatalog;
}
