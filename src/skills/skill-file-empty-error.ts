import { SKILL_PAGE_BASE_URL } from '../links.js';

/**
 * Raised when a skill's SKILL.md exists but holds nothing but whitespace (a failed download,
 * a truncated copy). Like SkillNotInstalledError, the message tells the developer what to do.
 * @public Callers tell it apart with instanceof (the tests do, through dist/).
 */
export class SkillFileEmptyError extends Error {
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
