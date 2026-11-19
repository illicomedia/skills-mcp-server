/**
 * Results and options for pruneSkills (prune.ts).
 */

export interface PruneSkillsOptions {
  confirm?: boolean;
  keepSkills?: string[];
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
