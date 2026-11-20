/**
 * Catalog skill metadata (skills-catalog.json, read by skill-catalog.ts; APIs in catalog.ts).
 */

export type SkillTier = 'free' | 'pro' | 'enterprise';

/** @public */
export type SkillCategory = 'core' | 'language' | 'quality' | 'compliance' | 'enterprise';

/** One published version of a skill: its SemVer and the SHA3-512 of its SKILL.md and LICENSE. */
export interface SkillVersion {
  readonly version: string;
  /** "sha3-512:<hex>" of the published SKILL.md. */
  readonly skill: string;
  /** "sha3-512:<hex>" of the published LICENSE. */
  readonly license: string;
}

export interface SkillMetadata {
  readonly id: string;
  readonly name: string;
  readonly tier: SkillTier;
  readonly category: SkillCategory;
  readonly description: string;
  readonly rulesSummary: readonly string[];
  /** The published versions this build accepts, newest first (at most 3). */
  readonly versions: readonly SkillVersion[];
}

/** A skill's published files, read together from one folder (see loadSkillFiles). */
export interface SkillFiles {
  /** The folder both files were read from. */
  folder: string;
  /** SKILL.md: the rules. */
  skill: string;
  /** LICENSE: the terms the skill was published with. */
  license: string;
}
