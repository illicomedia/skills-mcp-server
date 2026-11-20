/**
 * Results and options for pruneSkills (prune.ts).
 */

import type { SkillCatalog } from './skill-catalog.js';

export interface PruneSkillsOptions {
  confirm?: boolean;
  keepSkills?: string[];
  /** The catalog that names the skills: the shipped one by default. */
  catalog?: SkillCatalog;
}

export interface PruneSkillsResult {
  projectPath: string;
  success: boolean;
  previewOnly: boolean;
  requiresConfirmation: boolean;
  detectedSkills: string[];
  archivedSkills: string[];
  retainedSkills: string[];
  archiveDirectory: string;
  summaryMessage: string;
}
