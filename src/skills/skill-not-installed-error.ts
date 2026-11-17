import { SKILL_PAGE_BASE_URL } from '../links.js';

/**
 * Raised when a known skill has no SKILL.md on disk. The message tells the agent to stop
 * and how the developer can install the skill, instead of letting it improvise rules.
 * @public Callers tell it apart with instanceof (the tests do, through dist/).
 */
export class SkillNotInstalledError extends Error {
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
