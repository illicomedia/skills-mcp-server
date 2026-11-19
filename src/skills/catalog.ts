import path from 'node:path';
import process from 'node:process';
import { exists, readProjectText } from '../security/path-guard.js';
import {
  SkillFileEmptyError,
  SkillLicenseMissingError,
  SkillNotInstalledError,
} from './catalog.errors.js';
import type { SkillFiles, SkillMetadata, SkillTier } from './catalog.types.js';
import { SKILLS_CATALOG } from './catalog-data.js';

/** Skills available under the given license tier. */
function getAvailableSkills(userTier: SkillTier): SkillMetadata[] {
  if (userTier === 'enterprise') {
    return SKILLS_CATALOG;
  }
  if (userTier === 'pro') {
    return SKILLS_CATALOG.filter((s) => s.tier === 'free' || s.tier === 'pro');
  }
  return SKILLS_CATALOG.filter((s) => s.tier === 'free');
}

/** Catalog entry for `id`, or undefined. */
function findSkill(id: string): SkillMetadata | undefined {
  return SKILLS_CATALOG.find((s) => s.id === id);
}

/** The folders a skill is read from, in order: a download first, then the installed copy. */
function skillFolders(skillId: string, base: string): string[] {
  return [
    path.join(base, 'skills', 'free', skillId),
    path.join(base, 'skills', 'pro', skillId),
    path.join(base, 'skills', 'enterprise', skillId),
    path.join(base, 'skills', skillId),
    path.join(base, '.agents', 'skills', skillId),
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
  | { readonly state: 'found'; readonly files: SkillFiles };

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
  return { state: 'found', files: { folder, skill, license } };
}

/**
 * A skill's published files, from the first folder holding a non-blank SKILL.md. Its LICENSE must
 * sit in that same folder, so a SKILL.md without it is blocked even when a complete copy exists
 * further down. Nothing is ever synthesized: an agent would follow invented rules, and a LICENSE
 * from elsewhere would misstate the skill's terms (B8, B9). An empty SKILL.md gives
 * SkillFileEmptyError, none at all SkillNotInstalledError.
 */
function loadSkillFiles(skillId: string, searchDir?: string): SkillFiles {
  if (!findSkill(skillId)) {
    throw new Error(`Unknown skill: ${skillId}`);
  }
  const folders = skillFolders(skillId, searchDir ?? process.cwd());
  let firstEmpty: string | undefined;
  for (const folder of folders) {
    const copy = copyIn(skillId, folder);
    if (copy.state === 'found') {
      return copy.files;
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

/** A skill's rules (SKILL.md), from a complete published copy (see loadSkillFiles). */
function loadSkillContent(skillId: string, searchDir?: string): string {
  return loadSkillFiles(skillId, searchDir).skill;
}

export { findSkill, getAvailableSkills, loadSkillContent, loadSkillFiles };
