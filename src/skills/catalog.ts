import path from 'node:path';
import process from 'node:process';
import type { LicenseValidationResult } from '../license/license.types.js';
import { resolveSkillLicense } from '../license/templates.js';
import { exists, readProjectText } from '../security/path-guard.js';
import { SkillFileEmptyError, SkillNotInstalledError } from './catalog.errors.js';
import type { SkillMetadata, SkillTier } from './catalog.types.js';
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

/**
 * Loads SKILL.md from the project (tiered skills/, flat skills/, or .agents/skills/).
 * Never synthesizes rules: empty file → SkillFileEmptyError; missing → SkillNotInstalledError.
 */
function loadSkillContent(skillId: string, searchDir?: string): string {
  const meta = findSkill(skillId);
  if (!meta) {
    throw new Error(`Unknown skill: ${skillId}`);
  }

  const base = searchDir ?? process.cwd();
  const candidatePaths = [
    path.join(base, 'skills', 'free', skillId, 'SKILL.md'),
    path.join(base, 'skills', 'pro', skillId, 'SKILL.md'),
    path.join(base, 'skills', 'enterprise', skillId, 'SKILL.md'),
    path.join(base, 'skills', skillId, 'SKILL.md'),
    path.join(base, '.agents', 'skills', skillId, 'SKILL.md'),
  ];

  let firstEmpty: string | undefined;
  for (const p of candidatePaths.filter((candidate) => exists(candidate))) {
    try {
      const content = readProjectText(p);
      if (content.trim() !== '') {
        return content;
      }
      firstEmpty ??= p;
    } catch {
      // Unreadable (a directory, no permission): treated like a missing file
    }
  }

  if (firstEmpty) {
    throw new SkillFileEmptyError(skillId, firstEmpty);
  }

  throw new SkillNotInstalledError(skillId, candidatePaths);
}

/** LICENSE text for a skill (bundled template or project override). */
function loadSkillLicense(
  skillId: string,
  license: LicenseValidationResult,
  searchDir?: string,
): string {
  const meta = findSkill(skillId);
  if (!meta) {
    throw new Error(`Unknown skill: ${skillId}`);
  }
  return resolveSkillLicense(meta, license, searchDir);
}

export { findSkill, getAvailableSkills, loadSkillContent, loadSkillLicense };
