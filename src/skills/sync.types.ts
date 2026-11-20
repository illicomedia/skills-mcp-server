/**
 * Results and options for syncWorkspaceSkills (sync.ts).
 */

import type { SkillTier } from './catalog.types.js';
import type { InstallSkillResult } from './installer.types.js';
import type { SkillCatalog } from './skill-catalog.js';

export interface SyncWorkspaceOptions {
  confirm?: boolean;
  /** The catalog skills are checked against: the shipped one by default. */
  catalog?: SkillCatalog;
}

export interface SyncWorkspaceResult {
  projectPath: string;
  activeTier: SkillTier;
  installed: InstallSkillResult[];
  skippedUnauthorized: InstallSkillResult[];
  /** Skills that could not be installed for another reason (e.g. no SKILL.md available). */
  failed: InstallSkillResult[];
  detectedSkills: string[];
  summaryMessage: string;
}
