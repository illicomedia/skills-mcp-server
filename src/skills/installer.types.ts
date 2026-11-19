/**
 * Results and options for installSkill (installer.ts).
 */

import type { SkillTier } from './catalog.types.js';

export interface InstallSkillOptions {
  confirm?: boolean;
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
