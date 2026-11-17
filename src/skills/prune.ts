import path from 'node:path';
import process from 'node:process';
import {
  copyDirInside,
  exists,
  isDirectory,
  isSymbolicLink,
  listDir,
  makeDirInside,
  realPath,
  removeInside,
  renameInside,
  validateSafeProjectPath,
} from '../security/path-guard.js';
import { findSkill } from './catalog.js';
import { detectProjectSkills } from './stack-detection.js';

/** A folder, or a link to a safe folder, that holds a skill. An unreadable entry is not a skill. */
function isInstalledSkill(skillsDir: string, name: string): boolean {
  const fullPath = path.join(skillsDir, name);
  try {
    if (!isDirectory(fullPath)) {
      return false;
    }
    if (isSymbolicLink(fullPath)) {
      validateSafeProjectPath(realPath(fullPath), 'prune_skills symlink target');
    }
    return exists(path.join(fullPath, 'SKILL.md')) || findSkill(name) !== undefined;
  } catch {
    return false;
  }
}

/** Moves a skill inside the project, copying when a move is impossible (another device). */
function archiveSkill(root: string, src: string, dest: string): boolean {
  try {
    removeInside(root, dest);
    renameInside(root, src, dest);
    return true;
  } catch {
    try {
      copyDirInside(root, src, dest);
      removeInside(root, src);
      return true;
    } catch {
      return false;
    }
  }
}

/** The skills a project keeps: those of its stacks, the core ones, and the ones asked for. */
function neededSkills(root: string, keepSkills: unknown): Set<string> {
  const needed = new Set(detectProjectSkills(root));
  needed.add('qa-core');
  needed.add('dev-flow');
  if (Array.isArray(keepSkills)) {
    for (const id of keepSkills) {
      if (typeof id === 'string' && id.trim()) {
        needed.add(id.trim());
      }
    }
  }
  return needed;
}

/** What a prune decides: where it works and which installed skills go or stay. */
interface PrunePlan {
  root: string;
  skillsDir: string;
  archiveDir: string;
  /** Every skill the project keeps (reported as `detectedSkills`). */
  detected: string[];
  installed: string[];
  unneeded: string[];
  retained: string[];
}

function previewMessage({ root, archiveDir, unneeded, retained }: PrunePlan): string {
  const unneededList = unneeded
    .map((s) => `  - 📦 **\`${s}\`** (Not detected in project files)`)
    .join('\n');
  const retainedList = retained.map((s) => `  - ✓ **\`${s}\`** (Active stack)`).join('\n');
  let message = '# [DRY-RUN PREVIEW] Safe Skill Archiving (Prune)\n\n';
  message +=
    '> [!NOTE] **Non-Destructive Archiving**: Files will be moved to `.agents/.archive/`, not deleted.\n';
  message +=
    '> They become inactive for the AI agent to save context window tokens, but remain 100% recoverable.\n\n';
  message += `Target Project: \`${root}\`\n`;
  message += `Archive Destination: \`${archiveDir}\`\n\n`;
  message += `### Unneeded Skills to Archive (${unneeded.length}):\n${unneededList}\n\n`;
  if (retained.length > 0) {
    message += `### Active Skills to Retain (${retained.length}):\n${retainedList}\n\n`;
  }
  message += '### Next Steps for AI Agent:\n';
  message += `1. Ask developer for approval: "I identified ${unneeded.length} unneeded skill(s) in this project (${unneeded.join(', ')}). Would you like me to archive them to .agents/.archive/?"\n`;
  message += '2. Re-run `prune_skills` with `confirm: true` only after developer approves.\n';
  return message;
}

function archivedMessage(
  { archiveDir, retained }: PrunePlan,
  archived: string[],
  failed: string[],
): string {
  const archivedList = archived
    .map((s) => `  - 📦 **\`${s}\`** -> \`.agents/.archive/${s}/\``)
    .join('\n');
  const retainedList = retained.map((s) => `  - ✓ **\`${s}\`** (Active)`).join('\n');
  let message = `# Fredo QA Skills: Successfully Archived (${archived.length})\n\n`;
  message +=
    '> [!NOTE] **Non-Destructive**: Skills have been moved from `.agents/skills/` to `.agents/.archive/`.\n';
  message +=
    '> They are now inactive for AI agents, saving context tokens, but remain 100% recoverable.\n\n';
  message += `Archive Location: \`${archiveDir}\`\n\n`;
  message += `### Archived Skills:\n${archivedList}\n\n`;
  if (retained.length > 0) {
    message += `### Active Retained Skills (${retained.length}):\n${retainedList}\n\n`;
  }
  if (failed.length > 0) {
    message += `⚠️ Failed to move: ${failed.join(', ')}\n`;
  }
  return message;
}

/** Moves each unneeded skill to the archive: which ones moved, which ones could not. */
function archiveAll({ root, skillsDir, archiveDir, unneeded }: PrunePlan) {
  const archived: string[] = [];
  const failed: string[] = [];
  for (const skillId of unneeded) {
    const moved = archiveSkill(root, path.join(skillsDir, skillId), path.join(archiveDir, skillId));
    (moved ? archived : failed).push(skillId);
  }
  return { archived, failed };
}

type PruneFields = Partial<PruneSkillsResult> & { summaryMessage: string };

/** A prune result: nothing previewed, archived or retained unless `fields` says so. */
function pruneResult(root: string, archiveDir: string, fields: PruneFields): PruneSkillsResult {
  return {
    projectPath: root,
    success: true,
    previewOnly: false,
    requiresConfirmation: false,
    detectedSkills: [],
    archivedSkills: [],
    retainedSkills: [],
    archiveDirectory: archiveDir,
    ...fields,
  };
}

/** Carries out a plan: nothing to archive, a preview, or the archiving itself once confirmed. */
function applyPlan(plan: PrunePlan, confirm: boolean): PruneSkillsResult {
  const { root, skillsDir, archiveDir, detected, installed, unneeded, retained } = plan;
  const result = (fields: PruneFields) =>
    pruneResult(root, archiveDir, { detectedSkills: detected, ...fields });
  if (unneeded.length === 0) {
    return result({
      retainedSkills: retained,
      summaryMessage:
        '# [CLEAN] Workspace Skills Up to Date\n\n' +
        `All ${installed.length} installed skill(s) in \`${skillsDir}\` match this repository's active stacks.\n` +
        'No unneeded skills detected for archiving.',
    });
  }
  if (!confirm) {
    return result({
      previewOnly: true,
      requiresConfirmation: true,
      archivedSkills: unneeded,
      retainedSkills: retained,
      summaryMessage: previewMessage(plan),
    });
  }
  try {
    makeDirInside(root, archiveDir);
  } catch (err) {
    return result({
      success: false,
      retainedSkills: installed,
      summaryMessage: `Failed to create archive directory \`${archiveDir}\`: ${(err as Error).message}`,
    });
  }
  const { archived, failed } = archiveAll(plan);
  return result({
    archivedSkills: archived,
    retainedSkills: retained,
    summaryMessage: archivedMessage(plan, archived, failed),
  });
}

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

/**
 * Safely prunes unneeded QA skills from .agents/skills/ by archiving them to .agents/.archive/
 * based on detected project tech stacks and optional explicit whitelist.
 * Non-destructive: moves files rather than permanently deleting them.
 * Requires explicit confirm: true to perform moves (safe preview by default).
 */
export function pruneSkills(
  projectPath: string = process.cwd(),
  options?: PruneSkillsOptions,
): PruneSkillsResult {
  const root = validateSafeProjectPath(projectPath, 'prune_skills');
  const skillsDir = path.join(root, '.agents', 'skills');
  const archiveDir = path.join(root, '.agents', '.archive');
  if (!exists(skillsDir)) {
    return pruneResult(root, archiveDir, {
      summaryMessage: `# Prune Skills: Nothing to do\n\nNo \`.agents/skills/\` directory exists in \`${root}\`.`,
    });
  }
  const needed = neededSkills(root, options?.keepSkills);
  const detected = Array.from(needed);
  let installed: string[];
  try {
    installed = listDir(skillsDir).filter((name) => isInstalledSkill(skillsDir, name));
  } catch (err) {
    return pruneResult(root, archiveDir, {
      success: false,
      detectedSkills: detected,
      summaryMessage: `Failed to read .agents/skills/: ${(err as Error).message}`,
    });
  }
  const plan: PrunePlan = {
    root,
    skillsDir,
    archiveDir,
    detected,
    installed,
    unneeded: installed.filter((id) => !needed.has(id)),
    retained: installed.filter((id) => needed.has(id)),
  };
  return applyPlan(plan, Boolean(options?.confirm));
}
