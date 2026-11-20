/**
 * Results and options for installSkill (installer.ts).
 */

import type { SkillTier } from './catalog.types.js';
import type { SkillCatalog } from './skill-catalog.js';

export interface InstallSkillOptions {
  confirm?: boolean;
  /** The catalog skills are checked against: the shipped one by default. */
  catalog?: SkillCatalog;
}

export interface InstallSkillResult {
  success: boolean;
  skillId: string;
  skillName?: string;
  tier?: SkillTier;
  installedFiles: string[];
  targetDirectory?: string;
  message: string;
  requiresAuth?: boolean;
  requiredTier?: SkillTier;
  promptRecommendation?: string;
  previewOnly?: boolean;
  requiresConfirmation?: boolean;
}
