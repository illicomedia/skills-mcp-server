import path from 'node:path';
import process from 'node:process';
import { exists, readProjectText } from '../security/path-guard.js';
import {
  SkillFileEmptyError,
  SkillLicenseMissingError,
  SkillNotInstalledError,
} from './catalog.errors.js';
import type { SkillCopy, SkillFiles } from './catalog.types.js';
import { verifiedCopy } from './integrity.js';
import { SKILLS_DIR } from './paths.js';
import { SKILL_CATALOG, type SkillCatalog } from './skill-catalog.js';

/** The folders a skill is read from, in order: a download first, then the installed copy. */
function skillFolders(skillId: string, base: string): string[] {
  return [
    path.join(base, 'skills', 'free', skillId),
    path.join(base, 'skills', 'pro', skillId),
    path.join(base, 'skills', 'enterprise', skillId),
    path.join(base, 'skills', skillId),
    path.join(base, ...SKILLS_DIR, skillId),
  ];
}

/** A file's text, or undefined when it is missing or unreadable (a folder, no permission). */
function readIfPresent(file: string): string | undefined {
  if (!exists(file)) {
    return undefined;
  }
  try {
    return readProjectText(file);
  } catch {
    return undefined;
  }
}

/** What one folder holds of a skill: nothing, a blank SKILL.md, or its published files. */
type FolderCopy =
  | { readonly state: 'absent' }
  | { readonly state: 'empty'; readonly skillFile: string }
  | { readonly state: 'found'; readonly copy: SkillCopy };

/**
 * The skill copy in `folder`. A SKILL.md without a non-blank LICENSE beside it throws
 * SkillLicenseMissingError: every published skill has one.
 */
function copyIn(skillId: string, folder: string): FolderCopy {
  const skillFile = path.join(folder, 'SKILL.md');
  const skill = readIfPresent(skillFile);
  if (skill === undefined) {
    return { state: 'absent' };
  }
  // A blank file is not a skill: installing it would report success and give an agent no rules.
  if (skill.trim() === '') {
    return { state: 'empty', skillFile };
  }
  const license = readIfPresent(path.join(folder, 'LICENSE'));
  if (license === undefined || license.trim() === '') {
    throw new SkillLicenseMissingError(skillId, folder);
  }
  return { state: 'found', copy: { folder, skill, license } };
}

/**
 * A skill's published files, from the first folder holding a non-blank SKILL.md. Its LICENSE must
 * sit in that same folder, so a SKILL.md without it is blocked even when a complete copy exists
 * further down. Nothing is ever synthesized: an agent would follow invented rules, and a LICENSE
 * from elsewhere would misstate the skill's terms (B8, B9). The copy must then match a version the
 * catalog pins (integrity.ts), or it is blocked too. An empty SKILL.md gives SkillFileEmptyError,
 * none at all SkillNotInstalledError.
 */
function loadSkillFiles(
  skillId: string,
  searchDir?: string,
  catalog: SkillCatalog = SKILL_CATALOG,
): SkillFiles {
  const meta = catalog.find(skillId);
  if (meta === undefined) {
    throw new Error(`Unknown skill: ${skillId}`);
  }
  const folders = skillFolders(skillId, searchDir ?? process.cwd());
  let firstEmpty: string | undefined;
  for (const folder of folders) {
    const copy = copyIn(skillId, folder);
    if (copy.state === 'found') {
      return verifiedCopy(meta, copy.copy);
    }
    if (copy.state === 'empty') {
      firstEmpty ??= copy.skillFile;
    }
  }
  if (firstEmpty) {
    throw new SkillFileEmptyError(skillId, firstEmpty);
  }
  throw new SkillNotInstalledError(
    skillId,
    folders.map((folder) => path.join(folder, 'SKILL.md')),
  );
}

export { loadSkillFiles };
