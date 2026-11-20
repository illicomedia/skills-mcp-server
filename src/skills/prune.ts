import path from 'node:path';
import process from 'node:process';
import {
  exists,
  isDirectory,
  isSymbolicLink,
  listDir,
  ProjectRoot,
  realPath,
  validateSafeProjectPath,
} from '../security/path-guard.js';
import type { PruneSkillsOptions, PruneSkillsResult } from './prune.types.js';
import { SKILL_CATALOG, type SkillCatalog } from './skill-catalog.js';
import { detectProjectSkills } from './stack-detection.js';
import { CORE_SKILL_IDS } from './stack-indicators.js';

/** Format an unknown throw (exported for unit tests of both branches). */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A folder, or a link to a safe folder, that holds a skill. An unreadable entry is not a skill. */
function isInstalledSkill(skillsDir: string, name: string, catalog: SkillCatalog): boolean {
  const fullPath = path.join(skillsDir, name);
  try {
    if (!isDirectory(fullPath)) {
      return false;
    }
    if (isSymbolicLink(fullPath)) {
      validateSafeProjectPath(realPath(fullPath), 'prune_skills symlink target');
    }
    return exists(path.join(fullPath, 'SKILL.md')) || catalog.has(name);
  } catch {
    return false;
  }
}

/** Where installed skills live, and where a prune moves them, under the project. */
const SKILLS_DIR = ['.agents', 'skills'] as const;
const ARCHIVE_DIR = ['.agents', '.archive'] as const;

/** The skills a project keeps: those of its stacks, the core ones, and the ones asked for. */
function neededSkills(root: string, keepSkills: unknown): Set<string> {
  const needed = new Set(detectProjectSkills(root));
  for (const id of CORE_SKILL_IDS) {
    needed.add(id);
  }
  if (Array.isArray(keepSkills)) {
    for (const id of keepSkills) {
      if (typeof id === 'string' && id.trim()) {
        needed.add(id.trim());
      }
    }
  }
  return needed;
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

/** What a prune decides for a project: which installed skills go to the archive, which stay. */
class PrunePlan {
  readonly #root: ProjectRoot;
  readonly #skillsDir: string;
  readonly #archiveDir: string;
  /** Every skill the project keeps (reported as `detectedSkills`). */
  readonly #detected: string[];
  readonly #installed: string[];
  readonly #unneeded: string[];
  readonly #retained: string[];

  constructor(root: ProjectRoot, installed: string[], needed: ReadonlySet<string>) {
    this.#root = root;
    this.#skillsDir = root.join(...SKILLS_DIR);
    this.#archiveDir = root.join(...ARCHIVE_DIR);
    this.#detected = Array.from(needed);
    this.#installed = installed;
    this.#unneeded = installed.filter((id) => !needed.has(id));
    this.#retained = installed.filter((id) => needed.has(id));
  }

  /** Nothing to archive, a preview, or the archiving itself once confirmed. */
  carryOut(confirm: boolean): PruneSkillsResult {
    if (this.#unneeded.length === 0) {
      return this.#result({
        retainedSkills: this.#retained,
        summaryMessage:
          '# [CLEAN] Workspace Skills Up to Date\n\n' +
          `All ${this.#installed.length} installed skill(s) in \`${this.#skillsDir}\` match this repository's active stacks.\n` +
          'No unneeded skills detected for archiving.',
      });
    }
    if (!confirm) {
      return this.#result({
        previewOnly: true,
        requiresConfirmation: true,
        archivedSkills: this.#unneeded,
        retainedSkills: this.#retained,
        summaryMessage: this.#previewMessage(),
      });
    }
    try {
      this.#root.makeDir(this.#archiveDir);
    } catch (err) {
      return this.#result({
        success: false,
        retainedSkills: this.#installed,
        summaryMessage: `Failed to create archive directory \`${this.#archiveDir}\`: ${errorMessage(err)}`,
      });
    }
    const { archived, failed } = this.#archiveAll();
    return this.#result({
      archivedSkills: archived,
      retainedSkills: this.#retained,
      summaryMessage: this.#archivedMessage(archived, failed),
    });
  }

  #result(fields: PruneFields): PruneSkillsResult {
    return pruneResult(this.#root.path, this.#archiveDir, {
      detectedSkills: this.#detected,
      ...fields,
    });
  }

  #previewMessage(): string {
    const unneededList = this.#unneeded
      .map((s) => `  - 📦 **\`${s}\`** (Not detected in project files)`)
      .join('\n');
    const retainedList = this.#retained.map((s) => `  - ✓ **\`${s}\`** (Active stack)`).join('\n');
    let message = '# [DRY-RUN PREVIEW] Safe Skill Archiving (Prune)\n\n';
    message +=
      '> [!NOTE] **Non-Destructive Archiving**: Files will be moved to `.agents/.archive/`, not deleted.\n';
    message +=
      '> They become inactive for the AI agent to save context window tokens, but remain 100% recoverable.\n\n';
    message += `Target Project: \`${this.#root.path}\`\n`;
    message += `Archive Destination: \`${this.#archiveDir}\`\n\n`;
    message += `### Unneeded Skills to Archive (${this.#unneeded.length}):\n${unneededList}\n\n`;
    if (this.#retained.length > 0) {
      message += `### Active Skills to Retain (${this.#retained.length}):\n${retainedList}\n\n`;
    }
    message += '### Next Steps for AI Agent:\n';
    message += `1. Ask developer for approval: "I identified ${this.#unneeded.length} unneeded skill(s) in this project (${this.#unneeded.join(', ')}). Would you like me to archive them to .agents/.archive/?"\n`;
    message += '2. Re-run `prune_skills` with `confirm: true` only after developer approves.\n';
    return message;
  }

  #archivedMessage(archived: string[], failed: string[]): string {
    const archivedList = archived
      .map((s) => `  - 📦 **\`${s}\`** -> \`.agents/.archive/${s}/\``)
      .join('\n');
    const retainedList = this.#retained.map((s) => `  - ✓ **\`${s}\`** (Active)`).join('\n');
    let message = `# Fredo QA Skills: Successfully Archived (${archived.length})\n\n`;
    message +=
      '> [!NOTE] **Non-Destructive**: Skills have been moved from `.agents/skills/` to `.agents/.archive/`.\n';
    message +=
      '> They are now inactive for AI agents, saving context tokens, but remain 100% recoverable.\n\n';
    message += `Archive Location: \`${this.#archiveDir}\`\n\n`;
    message += `### Archived Skills:\n${archivedList}\n\n`;
    if (this.#retained.length > 0) {
      message += `### Active Retained Skills (${this.#retained.length}):\n${retainedList}\n\n`;
    }
    if (failed.length > 0) {
      message += `⚠️ Failed to move: ${failed.join(', ')}\n`;
    }
    return message;
  }

  /** Moves each unneeded skill to the archive: which ones moved, which ones could not. */
  #archiveAll(): { archived: string[]; failed: string[] } {
    const archived: string[] = [];
    const failed: string[] = [];
    for (const skillId of this.#unneeded) {
      (this.#archive(skillId) ? archived : failed).push(skillId);
    }
    return { archived, failed };
  }

  /** Moves a skill inside the project, copying when a move is impossible (another device). */
  #archive(skillId: string): boolean {
    const from = path.join(this.#skillsDir, skillId);
    const to = path.join(this.#archiveDir, skillId);
    try {
      this.#root.remove(to);
      this.#root.rename(from, to);
      return true;
    } catch {
      try {
        this.#root.copyDir(from, to);
        this.#root.remove(from);
        return true;
      } catch {
        return false;
      }
    }
  }
}

/**
 * Safely prunes unneeded QA skills from .agents/skills/ by archiving them to .agents/.archive/
 * based on detected project tech stacks and optional explicit whitelist.
 * Non-destructive: moves files rather than permanently deleting them.
 * Requires explicit confirm: true to perform moves (safe preview by default).
 */
function pruneSkills(
  projectPath: string = process.cwd(),
  options?: PruneSkillsOptions,
): PruneSkillsResult {
  const root = new ProjectRoot(projectPath, 'prune_skills');
  const skillsDir = root.join(...SKILLS_DIR);
  const archiveDir = root.join(...ARCHIVE_DIR);
  if (!exists(skillsDir)) {
    return pruneResult(root.path, archiveDir, {
      summaryMessage: `# Prune Skills: Nothing to do\n\nNo \`.agents/skills/\` directory exists in \`${root.path}\`.`,
    });
  }
  const needed = neededSkills(root.path, options?.keepSkills);
  let installed: string[];
  try {
    const catalog = options?.catalog ?? SKILL_CATALOG;
    installed = listDir(skillsDir).filter((name) => isInstalledSkill(skillsDir, name, catalog));
  } catch (err) {
    return pruneResult(root.path, archiveDir, {
      success: false,
      detectedSkills: Array.from(needed),
      summaryMessage: `Failed to read .agents/skills/: ${errorMessage(err)}`,
    });
  }
  return new PrunePlan(root, installed, needed).carryOut(Boolean(options?.confirm));
}

/** @public Test helper for failure-message branches. */
export { errorMessage, pruneSkills };
