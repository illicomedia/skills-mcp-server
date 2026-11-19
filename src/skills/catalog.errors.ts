/**
 * Typed failures from loadSkillFiles (catalog.ts). Callers discriminate with instanceof.
 * The classes stay in one module: same throw site, same consumers.
 */
// biome-ignore lint/style/noExcessiveClassesPerFile: sibling catalog-load errors share one module by design.
import { SKILL_PAGE_BASE_URL } from '../links.js';

/**
 * Raised when a known skill has no SKILL.md on disk. The message tells the agent to stop
 * and how the developer can install the skill, instead of letting it improvise rules.
 */
class SkillNotInstalledError extends Error {
  readonly skillId: string;
  readonly searchedPaths: string[];

  constructor(skillId: string, searchedPaths: string[]) {
    super(
      `Skill '${skillId}' is not installed in this project: no SKILL.md found ` +
        `(searched: ${searchedPaths.join(', ')}). This MCP server does not ship skill files. ` +
        `Ask the developer to download the skill from ${SKILL_PAGE_BASE_URL}/${skillId} ` +
        `and extract it into .agents/skills/${skillId}/, then retry. ` +
        'Do not apply or invent rules for this skill until it is installed.',
    );
    this.name = 'SkillNotInstalledError';
    this.skillId = skillId;
    this.searchedPaths = searchedPaths;
  }
}

/**
 * Raised when a skill's SKILL.md exists but holds nothing but whitespace (a failed download,
 * a truncated copy). The message tells the developer what to do.
 */
class SkillFileEmptyError extends Error {
  readonly skillId: string;
  readonly emptyPath: string;

  constructor(skillId: string, emptyPath: string) {
    super(
      `Skill '${skillId}' has an empty SKILL.md (${emptyPath}). The file looks like a failed ` +
        `or truncated download: download the skill again from ${SKILL_PAGE_BASE_URL}/${skillId} ` +
        `and extract it into .agents/skills/${skillId}/, then retry. ` +
        'Do not apply or invent rules for this skill until it is installed.',
    );
    this.name = 'SkillFileEmptyError';
    this.skillId = skillId;
    this.emptyPath = emptyPath;
  }
}

/**
 * Raised when a skill's SKILL.md has no LICENSE beside it (missing, blank or unreadable). Every Fredo
 * QA skill is published with its LICENSE, so this copy was not published by Fredo QA: it is
 * blocked, never completed with a LICENSE from elsewhere or from the server.
 */
class SkillLicenseMissingError extends Error {
  readonly skillId: string;
  readonly folder: string;

  constructor(skillId: string, folder: string) {
    super(
      `Skill '${skillId}' has no LICENSE next to its SKILL.md (${folder}). Every Fredo QA skill ` +
        'is published with its LICENSE, so this copy was not published by Fredo QA and is blocked. ' +
        `Download the skill again from ${SKILL_PAGE_BASE_URL}/${skillId} and extract the whole ` +
        `folder into .agents/skills/${skillId}/, then retry. ` +
        'Do not apply or invent rules for this skill until it is installed.',
    );
    this.name = 'SkillLicenseMissingError';
    this.skillId = skillId;
    this.folder = folder;
  }
}

export { SkillFileEmptyError, SkillLicenseMissingError, SkillNotInstalledError };
