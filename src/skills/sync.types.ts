/**
 * Results and options for syncWorkspaceSkills (sync.ts).
 */

import type { SkillTier } from './catalog.types.js';
import type { InstallSkillResult } from './installer.types.js';

export interface SyncWorkspaceOptions {
  confirm?: boolean;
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
