import path from 'node:path';
import process from 'node:process';
import type { LicenseValidationResult } from '../license/license.types.js';
import { resolveSkillLicense } from '../license/templates.js';
import { exists, readProjectText } from '../security/path-guard.js';
import type { SkillMetadata, SkillTier } from './catalog.types.js';
import { SKILLS_CATALOG } from './catalog-data.js';
import { SkillFileEmptyError } from './skill-file-empty-error.js';
import { SkillNotInstalledError } from './skill-not-installed-error.js';

/**
 * Filter skills by active license tier
 */
export function getAvailableSkills(userTier: SkillTier): SkillMetadata[] {
  if (userTier === 'enterprise') {
    return SKILLS_CATALOG;
  }
  if (userTier === 'pro') {
    return SKILLS_CATALOG.filter((s) => s.tier === 'free' || s.tier === 'pro');
  }
  // Free tier
  return SKILLS_CATALOG.filter((s) => s.tier === 'free');
}

/**
 * Finds a skill by ID
 */
export function findSkill(id: string): SkillMetadata | undefined {
  return SKILLS_CATALOG.find((s) => s.id === id);
}

/**
 * Attempts to load the real SKILL.md from filesystem, or falls back to metadata
 */
export function loadSkillContent(skillId: string, searchDir?: string): string {
  const meta = findSkill(skillId);
  if (!meta) {
    throw new Error(`Unknown skill: ${skillId}`);
  }

  // Look for actual file on disk if available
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

  // A blank file is not a skill: installing it would report success and give an agent no rules.
  if (firstEmpty) {
    throw new SkillFileEmptyError(skillId, firstEmpty);
  }

  // The package ships no skill files. Never synthesize rules: an agent would follow
  // invented directives (e.g. scripts the project does not have).
  throw new SkillNotInstalledError(skillId, candidatePaths);
}

/**
 * Loads or generates a compliant LICENSE file for a skill
 */
export function loadSkillLicense(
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

// 3.x compatibility: 3.2.1 exported these names from this module, and the package declares no
// "exports", so they stay importable here (tests/ci/dist-surface.test.ts). 4.0.0 removes them.
/** @public */
// biome-ignore lint/performance/noBarrelFile: 3.x compatibility re-exports of 3.2.1's import paths, not a barrel.
export { SkillFileEmptyError } from './skill-file-empty-error.js';
/** @public */
export { SkillNotInstalledError } from './skill-not-installed-error.js';
